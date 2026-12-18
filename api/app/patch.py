"""The current patch, for the "Patch changes" tile on Home.

TODO: work this out for real: compare each player's champion pool (from match data) with
the patch notes, and count the champions in those pools that the patch changed. Until then
the numbers below are seeded.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class PatchSnapshot:
    label: str  # the patch, such as "26.24"
    champions_changed: int  # champions in your players' pools that this patch changed
    previous: int  # the same count for the previous patch, for the change badge


CURRENT_PATCH = PatchSnapshot(label="26.24", champions_changed=4, previous=2)
