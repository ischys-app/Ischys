"""Poser for the shared body: hip hinge, two-bone limbs toward a target, planted feet, hand grips.

Units are decimetres, z up, the body faces -y. Sides are ".L" (+x) and ".R".
A Pose starts as the standing body and accumulates one rigid transform per bone;
skin() blends them into vertices.
"""
import os, sys, json, math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from bodylib import body as B, mhlib, physique

rot_between = B._rot_between
rot_axis = B._rot_axis
SIDES = ((".L", 1.0), (".R", -1.0))

# Finger curl per phalanx, degrees, for each grip.
GRIPS = {
    "bar": ((80, 96, 70),),                     # curl of each finger joint: a closed fist around the bar
    "handle": ((84, 100, 74),),
    "open": None,
}
THUMB_IN = 0.6      # how far the thumb is drawn toward the index finger, 0..1


# The two figures the app ships: body build and physique pass, as in tools/muscle-map.
FIGURES = {"male": ("m1", (0.14, 0.08, 0.18)), "female": ("f2", None)}


def figure(name):
    body, sculpt = FIGURES[name]
    return Rig(body, sculpt)


def rx(deg):
    """Rotation about x. Positive leans the top of the body forward (toward -y)."""
    return rot_axis([1, 0, 0], math.radians(deg))


def ry(deg):
    return rot_axis([0, 1, 0], math.radians(deg))


def rz(deg):
    return rot_axis([0, 0, 1], math.radians(deg))


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def lerp(a, b, t):
    return a + (b - a) * t


class Rig:
    """The standing body of one build, with what the lookup maps need."""

    def __init__(self, body_name, sculpt=None):
        b = B.Body(body_name)
        v = b.pose(leg_in_deg=4.0)
        self.ref = v if body_name == "male" else B.Body("male").pose(leg_in_deg=4.0)
        self.armw = physique.arm_weight(b)
        if sculpt:
            v = physique.sculpt(b, v, self.armw, *sculpt)
        self.b = b; self.rest = v; self.faces = b.faces; self.bones = b.bones
        sk = json.load(open(os.path.join(mhlib.MH, "default.mhskel")))
        # joints of the standing body: the same vertex groups, on the standing mesh
        self.joint = {k: v[idx].mean(0) for k, idx in sk["joints"].items()}
        self.ground = float(v[:, 2].min())
        # which part of the reference surface faces the front
        n = np.zeros_like(self.ref)
        for f in self.faces:
            p = self.ref[f]
            n[f] += np.cross(p[1] - p[0], p[2] - p[0])
        chest = np.argmin(self.ref[:, 1] + 10 * np.abs(self.ref[:, 2] - 5.0) + 10 * np.abs(self.ref[:, 0] - 0.8))
        if n[chest, 1] > 0:
            n = -n
        self.front = (n[:, 1] < 0).astype(np.float32)
        # which vertices are hand: carried mostly by the wrist, the palm or a finger
        hw = np.zeros(len(v))
        for bone, (idx, w) in b.weights.items():
            if bone.startswith(("wrist", "metacarpal", "finger")):
                hw[idx] += w
        self.hand = (hw > 0.5).astype(np.float32)
        self._reach = None

    @property
    def reach(self):
        """Wrist to the middle of the closed fist: how far beyond the wrist a held bar is."""
        if self._reach is None:
            p = Pose(self); p._curl(".L", GRIPS["bar"])
            self._reach = float(np.linalg.norm(p.fist(".L") - self.head("wrist.L")))
        return self._reach

    def head(self, bone):
        return self.joint[self.bones[bone]["head"]]

    def tail(self, bone):
        return self.joint[self.bones[bone]["tail"]]

    def length(self, a, b):
        return float(np.linalg.norm(self.head(b) - self.head(a)))


class Pose:
    def __init__(self, rig):
        self.g = rig
        self.R = {b: np.eye(3) for b in rig.bones}
        self.T = {b: np.zeros(3) for b in rig.bones}
        for side in (".L", ".R"):
            self._close_fingers(side)

    # ---- rigid moves
    def apply(self, bone, rot, pivot):
        """Rotate a bone and everything below it about a point."""
        for b in self.g.b.descendants(bone):
            self.R[b] = rot @ self.R[b]
            self.T[b] = rot @ (self.T[b] - pivot) + pivot

    def all(self, rot, pivot):
        for b in self.g.bones:
            self.R[b] = rot @ self.R[b]
            self.T[b] = rot @ (self.T[b] - pivot) + pivot

    def move(self, d):
        d = np.asarray(d, float)
        for b in self.g.bones:
            self.T[b] = self.T[b] + d

    # ---- where things are now
    def cur(self, bone, p):
        return self.R[bone] @ p + self.T[bone]

    def J(self, bone):
        """Where this bone's head is now, as carried by its parent."""
        par = self.g.bones[bone]["parent"] or bone
        return self.cur(par, self.g.head(bone))

    def hipc(self):
        return 0.5 * (self.J("upperleg01.L") + self.J("upperleg01.R"))

    def point(self, bone, offset=(0, 0, 0), at="head"):
        """A point riding on a bone: its head or tail plus an offset in the bone's own frame."""
        base = self.g.head(bone) if at == "head" else self.g.tail(bone)
        return self.cur(bone, base) + self.R[bone] @ np.asarray(offset, float)

    # ---- limbs
    def _aim(self, b1, b2, b3, E, W):
        S = self.J(b1)
        self.apply(b1, rot_between(self.J(b2) - S, E - S), S)
        E2 = self.J(b2)
        self.apply(b2, rot_between(self.J(b3) - E2, W - E2), E2)

    def _two_bone(self, b1, b2, b3, W, pole):
        g = self.g
        S = self.J(b1)
        l1, l2 = g.length(b1, b2), g.length(b2, b3)
        W = np.asarray(W, float)
        d = np.linalg.norm(W - S)
        reach = (l1 + l2) * 0.999
        if d > reach:
            W = S + (W - S) * reach / d; d = reach
        d = max(d, abs(l1 - l2) + 1e-6)
        n = (W - S) / np.linalg.norm(W - S)
        a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        h = math.sqrt(max(l1 * l1 - a * a, 0.0))
        p = np.asarray(pole, float); p = p - (p @ n) * n
        p = p / (np.linalg.norm(p) + 1e-9)
        E = S + a * n + h * p
        self._aim(b1, b2, b3, E, W)
        return E, W

    def arm(self, side, wrist_target, pole):
        """Wrist to a target, elbow toward the pole. Returns (wrist, palm)."""
        E, W = self._two_bone("upperarm01" + side, "lowerarm01" + side, "wrist" + side, wrist_target, pole)
        return W, W + self.g.reach * unit(W - E)

    def arm_dirs(self, side, upper_dir, fore_dir):
        """Upper arm and forearm along given directions. Returns (wrist, palm)."""
        g = self.g
        b1, b2, b3 = "upperarm01" + side, "lowerarm01" + side, "wrist" + side
        S = self.J(b1)
        E = S + g.length(b1, b2) * unit(upper_dir); W = E + g.length(b2, b3) * unit(fore_dir)
        self._aim(b1, b2, b3, E, W)
        return W, W + self.g.reach * unit(fore_dir)

    def leg(self, side, ankle_target, pole, flat=True):
        """Ankle to a target, knee toward the pole; flat keeps the foot as it stands."""
        b3 = "foot" + side
        E, A = self._two_bone("upperleg01" + side, "lowerleg01" + side, b3, ankle_target, pole)
        if flat:
            self.apply(b3, self.R[b3].T, A)
        return A

    def leg_dirs(self, side, thigh_dir, shank_dir, flat=False):
        g = self.g
        b1, b2, b3 = "upperleg01" + side, "lowerleg01" + side, "foot" + side
        S = self.J(b1)
        E = S + g.length(b1, b2) * unit(thigh_dir); A = E + g.length(b2, b3) * unit(shank_dir)
        self._aim(b1, b2, b3, E, A)
        if flat:
            self.apply(b3, self.R[b3].T, A)
        return A

    def aim(self, bone, rest_vec, target_dir):
        """Turn a bone (and what hangs from it) about its own head so a vector of its rest pose points along target_dir."""
        self.apply(bone, rot_between(self.R[bone] @ np.asarray(rest_vec, float), np.asarray(target_dir, float)), self.J(bone))

    def foot(self, side, toe_dir):
        g = self.g
        self.aim("foot" + side, g.tail("foot" + side) - g.head("foot" + side), toe_dir)

    def hand(self, side, finger_dir):
        g = self.g
        self.aim("wrist" + side, g.tail("wrist" + side) - g.head("wrist" + side), finger_dir)

    def neck(self, deg):
        self.apply("neck01", rx(deg), self.J("neck01"))

    def spine(self, deg, bone="spine03"):
        """Bend the back forward (positive) from a spine bone up."""
        self.apply(bone, self.R[bone] @ rx(deg) @ self.R[bone].T, self.J(bone))

    # ---- hands
    def _close_fingers(self, side):
        """The body stands with its fingers spread; bring them together, the thumb in beside them.

        At picture size spread fingers read as a claw, so every hand starts closed: flat when it
        is open, a fist when it grips.
        """
        g = self.g
        dirs = {f: unit(g.tail(f"finger{f}-1{side}") - g.head(f"finger{f}-1{side}")) for f in range(1, 6)}
        along = unit(sum(dirs[f] for f in range(2, 6)))
        for f in range(2, 6):
            bone = f"finger{f}-1{side}"
            self.apply(bone, rot_between(dirs[f], along), g.head(bone))
        bone = "finger1-1" + side
        self.apply(bone, rot_between(dirs[1], unit(lerp(dirs[1], along, THUMB_IN))), g.head(bone))

    def grip(self, side, kind, axis=None):
        """Close the hand: 'bar', 'handle', or 'open' (leave it as it stands).

        axis is the direction of what is held. Given it, the hand first turns about the forearm
        (the shorter way) until the knuckles run along it, so the fingers wrap around the bar.
        """
        curl = GRIPS[kind]
        if curl is None:
            return
        g = self.g
        wrist = "wrist" + side
        # start from a straight wrist, so the hand ends the same however the wrist was aimed before
        fore0 = unit(self.J(wrist) - self.J("lowerarm01" + side))
        self.apply(wrist, rot_between(self.R[wrist] @ (g.tail(wrist) - g.head(wrist)), fore0), self.J(wrist))
        if axis is not None:
            wrist = "wrist" + side
            fore = unit(self.R[wrist] @ (g.tail(wrist) - g.head(wrist)))
            flat = lambda v: v - fore * np.dot(v, fore)
            across = flat(self.R[wrist] @ (g.head("finger5-1" + side) - g.head("finger2-1" + side)))
            want = flat(np.asarray(axis, float))
            if np.linalg.norm(want) > 0.2 and np.linalg.norm(across) > 1e-6:
                across = unit(across); want = unit(want)
                if np.dot(across, want) < 0:
                    want = -want
                ang = math.atan2(np.dot(np.cross(across, want), fore), np.dot(across, want))
                self.apply(wrist, rot_axis(fore, ang), self.J(wrist))
        self._curl(side, curl)
        # Bend the wrist so the loop of the curled fingers, not the knuckles, sits where the bar is:
        # on the line of the forearm, `reach` beyond the wrist (what arm() reports as the palm).
        W = self.J(wrist)
        self.apply(wrist, rot_between(self.fist(side) - W, unit(W - self.J("lowerarm01" + side))), W)

    def _curl(self, side, curl):
        g = self.g
        sx = 1.0 if side == ".L" else -1.0
        w = g.head("wrist" + side)
        n = np.cross(g.head("finger2-1" + side) - w, g.head("finger5-1" + side) - w)
        palm = unit(n) * (1.0 if n[0] * -sx > 0 else -1.0)      # standing, the palm faces the thigh
        for f in range(2, 6):
            for k in range(1, 4):
                bone = f"finger{f}-{k}{side}"
                d = self.R[bone] @ (g.tail(bone) - g.head(bone))
                p = self.R["wrist" + side] @ palm
                axis = np.cross(d, p)
                if np.linalg.norm(axis) < 1e-9:
                    continue
                self.apply(bone, rot_axis(axis, math.radians(curl[0][k - 1])), self.J(bone))
        # the thumb lies across the fingers: point it at the middle of the fist
        bone = "finger1-1" + side
        self.aim(bone, g.tail(bone) - g.head(bone), self.fist(side) - self.J(bone))

    def fist(self, side):
        """The middle of the loop the fingers make: where a held bar runs."""
        g = self.g
        pts = [self.cur(f"finger{f}-{k}{side}", g.head(f"finger{f}-{k}{side}")) for f in range(2, 6) for k in (1, 2, 3)]
        pts += [self.cur(f"finger{f}-3{side}", g.tail(f"finger{f}-3{side}")) for f in range(2, 6)]
        return np.mean(pts, axis=0)

    # ---- vertices
    def skin(self):
        g = self.g
        n = len(g.rest)
        acc = np.zeros((n, 3)); wsum = np.zeros(n)
        for b, (idx, w) in g.b.weights.items():
            if b not in g.bones:
                continue
            acc[idx] += w[:, None] * (g.rest[idx] @ self.R[b].T + self.T[b])
            wsum[idx] += w
        out = g.rest.copy()
        m = wsum > 1e-6
        out[m] = acc[m] / wsum[m][:, None]
        return out
