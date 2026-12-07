"""Reference alignment helpers that account for circular mitochondrial origins."""

from __future__ import annotations

from bisect import bisect_left
from collections import Counter, defaultdict

from Bio.Align import PairwiseAligner


def _circular_offset(reference: str, query: str, k: int = 17) -> tuple[int, int]:
    """Vote on the rotation between two mostly complete mitochondrial genomes."""
    positions: dict[str, list[int]] = defaultdict(list)
    circular_reference = reference + reference[: k - 1]
    for position in range(len(reference)):
        kmer = circular_reference[position : position + k]
        if set(kmer) <= set("ACGT"):
            positions[kmer].append(position)

    votes: Counter[int] = Counter()
    for query_position in range(max(0, len(query) - k + 1)):
        kmer = query[query_position : query_position + k]
        hits = positions.get(kmer, ())
        if set(kmer) <= set("ACGT") and len(hits) == 1:
            votes[(hits[0] - query_position) % len(reference)] += 1
    if not votes:
        return 0, 0
    offset, support = votes.most_common(1)[0]
    # Require several dispersed exact anchors before rotating a full molecule.
    minimum_support = max(20, len(query) // 250)
    return (offset, support) if support >= minimum_support else (0, support)


def _anchored_global_map(reference: str, query: str, k: int = 17) -> tuple[dict[int, int], set[int]]:
    """Map a near-complete pair using chained exact anchors and bounded gap alignments.

    A full dynamic-programming alignment of two ~17 kb mitogenomes is quadratic
    and can exhaust a small API container. Unique exact k-mers establish
    collinear anchor blocks; only the short intervals between them use DP.
    Intervals over 2 kb are left unmapped rather than risking costly or dubious
    coordinate transfer.
    """
    ref_positions: dict[str, list[int]] = defaultdict(list)
    for pos in range(max(0, len(reference) - k + 1)):
        word = reference[pos:pos + k]
        if set(word) <= set("ACGT"):
            ref_positions[word].append(pos)

    candidates = []
    for query_pos in range(max(0, len(query) - k + 1)):
        word = query[query_pos:query_pos + k]
        hits = ref_positions.get(word, ())
        if set(word) <= set("ACGT") and len(hits) == 1:
            candidates.append((query_pos, hits[0]))
    if not candidates:
        return {}, set()

    # Longest strictly increasing chain prevents repeated motifs from causing
    # anchors to jump backward across the molecule.
    tails: list[int] = []
    tail_indices: list[int] = []
    previous = [-1] * len(candidates)
    for index, (_query_pos, ref_pos) in enumerate(candidates):
        slot = bisect_left(tails, ref_pos)
        if slot:
            previous[index] = tail_indices[slot - 1]
        if slot == len(tails):
            tails.append(ref_pos)
            tail_indices.append(index)
        else:
            tails[slot] = ref_pos
            tail_indices[slot] = index
    chain = []
    cursor = tail_indices[-1]
    while cursor >= 0:
        chain.append(candidates[cursor])
        cursor = previous[cursor]
    chain.reverse()

    anchors = []
    for query_pos, ref_pos in chain:
        if not anchors or (query_pos >= anchors[-1][0] + k and ref_pos >= anchors[-1][1] + k):
            anchors.append((query_pos, ref_pos))
    if not anchors:
        return {}, set()

    aligner = PairwiseAligner()
    aligner.mode = "global"
    aligner.match_score = 2
    aligner.mismatch_score = -3
    aligner.open_gap_score = -8
    aligner.extend_gap_score = -0.25
    aligner.wildcard = "N"

    query_to_reference: dict[int, int] = {}
    aligned_query_positions: set[int] = set()

    def map_interval(query_start: int, query_end: int, ref_start: int, ref_end: int) -> None:
        q_part = query[query_start:query_end]
        r_part = reference[ref_start:ref_end]
        if not q_part or not r_part or max(len(q_part), len(r_part)) > 2000:
            return
        alignment = aligner.align(r_part, q_part)[0]
        for (r0, r1), (q0, q1) in zip(*alignment.aligned):
            for rp, qp in zip(range(r0, r1), range(q0, q1)):
                query_pos = query_start + qp
                query_to_reference[query_pos] = ref_start + rp
                aligned_query_positions.add(query_pos)

    previous_query_end = 0
    previous_ref_end = 0
    for query_pos, ref_pos in anchors:
        map_interval(previous_query_end, query_pos, previous_ref_end, ref_pos)
        for offset in range(k):
            query_position = query_pos + offset
            query_to_reference[query_position] = ref_pos + offset
            aligned_query_positions.add(query_position)
        previous_query_end = query_pos + k
        previous_ref_end = ref_pos + k
    map_interval(previous_query_end, len(query), previous_ref_end, len(reference))
    return query_to_reference, aligned_query_positions


def align_query_to_reference(reference: str, query: str) -> tuple[dict[int, int], set[int], int, int]:
    """Return query->reference coordinates, aligned query positions, offset and anchor support.

    Near-complete molecules are origin-normalized using unique k-mer votes then
    globally aligned. Short fragments use local alignment against a doubled
    circular reference so fragments crossing its arbitrary origin still map.
    N symbols are neutral during alignment and can be transferred from the
    reference only when their surrounding known sequence anchors the alignment.
    """
    if not reference or not query:
        return {}, set(), 0, 0
    near_complete = len(query) >= int(len(reference) * 0.6)
    if near_complete:
        offset, support = _circular_offset(reference, query)
        rotated_reference = reference[offset:] + reference[:offset]
        rotated_map, aligned_query_positions = _anchored_global_map(rotated_reference, query)
        # More divergent mitochondrial pairs may have few exact 17-mers.
        # Retry shorter unique anchors, retaining whichever map covers most
        # query bases without running a whole-genome quadratic alignment.
        if len(aligned_query_positions) < len(query) * 0.6:
            for anchor_size in (11, 9):
                candidate_map, candidate_aligned = _anchored_global_map(rotated_reference, query, anchor_size)
                if len(candidate_aligned) > len(aligned_query_positions):
                    rotated_map, aligned_query_positions = candidate_map, candidate_aligned
        query_to_reference = {
            query_position: (reference_position + offset) % len(reference)
            for query_position, reference_position in rotated_map.items()
        }
        return query_to_reference, aligned_query_positions, offset, support
    else:
        offset, support = 0, 0
        circular_reference = reference + reference
        aligner = PairwiseAligner()
        aligner.mode = "local"
        aligner.match_score = 2
        aligner.mismatch_score = -3
        aligner.open_gap_score = -8
        aligner.extend_gap_score = -0.25
        aligner.wildcard = "N"
        alignment = aligner.align(circular_reference, query)[0]
        coordinate_reference = circular_reference

    query_to_reference: dict[int, int] = {}
    aligned_query_positions: set[int] = set()
    for (ref_start, ref_end), (query_start, query_end) in zip(*alignment.aligned):
        for ref_position, query_position in zip(range(ref_start, ref_end), range(query_start, query_end)):
            reference_position = ref_position + offset if near_complete else ref_position
            query_to_reference[query_position] = reference_position % len(reference)
            aligned_query_positions.add(query_position)
    return query_to_reference, aligned_query_positions, offset, support
