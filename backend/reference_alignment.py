"""Reference alignment helpers that account for circular mitochondrial origins."""

from __future__ import annotations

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
        aligner = PairwiseAligner()
        aligner.mode = "global"
        aligner.match_score = 2
        aligner.mismatch_score = -3
        aligner.open_gap_score = -8
        aligner.extend_gap_score = -0.25
        aligner.wildcard = "N"
        alignment = aligner.align(rotated_reference, query)[0]
        coordinate_reference = rotated_reference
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
