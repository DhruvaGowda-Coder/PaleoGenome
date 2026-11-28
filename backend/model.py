import torch
import torch.nn as nn
import torch.nn.functional as F

BASE_TO_IDX = {"A": 0, "C": 1, "G": 2, "T": 3, "N": 4, "-": 5}
IDX_TO_BASE = {0: "A", 1: "C", 2: "G", 3: "T", 4: "N", 5: "-"}
NUM_BASES = len(BASE_TO_IDX)

class AncientDNAReconstructionNet(nn.Module):
    """
    Research prototype for filling bases hidden as N in mitochondrial sequences.
    Its training objective does not establish ancient-DNA damage correction,
    deamination detection, or species classification performance.
    Combines dilated 1D convolutions and bidirectional recurrent layers to
    predict A/C/G/T at masked positions.
    """
    def __init__(self, num_species=4, embed_dim=64, hidden_dim=64):
        super().__init__()
        self.embedding = nn.Embedding(NUM_BASES, embed_dim)

        # Dilated convolutions provide local sequence context.
        self.conv1 = nn.Conv1d(embed_dim, hidden_dim, kernel_size=5, padding=2)
        self.bn1 = nn.BatchNorm1d(hidden_dim)

        self.conv2 = nn.Conv1d(hidden_dim, hidden_dim, kernel_size=5, padding=4, dilation=2)
        self.bn2 = nn.BatchNorm1d(hidden_dim)

        self.conv3 = nn.Conv1d(hidden_dim, hidden_dim, kernel_size=5, padding=8, dilation=4)
        self.bn3 = nn.BatchNorm1d(hidden_dim)

        # Bidirectional Recurrent Layer
        self.gru = nn.GRU(
            input_size=hidden_dim,
            hidden_size=hidden_dim,
            num_layers=2,
            batch_first=True,
            bidirectional=True
        )

        # Head 1: Base Reconstruction (A, C, G, T = 4 classes per position)
        self.reconstruct_head = nn.Sequential(
            nn.Linear(hidden_dim * 2, hidden_dim),
            nn.GELU(),
            nn.Dropout(0.15),
            nn.Linear(hidden_dim, 4)
        )

        # Head 2: Species Phylogeny Identification
        self.species_head = nn.Sequential(
            nn.Linear(hidden_dim * 4, hidden_dim),
            nn.GELU(),
            nn.Dropout(0.2),
            nn.Linear(hidden_dim, num_species)
        )

    def forward(self, x):
        # x: (batch_size, seq_len)
        emb = self.embedding(x) # (B, L, embed_dim)
        h = emb.transpose(1, 2) # (B, embed_dim, L)

        h = F.gelu(self.bn1(self.conv1(h)))
        h = F.gelu(self.bn2(self.conv2(h)))
        h = F.gelu(self.bn3(self.conv3(h)))

        h = h.transpose(1, 2) # (B, L, hidden_dim)
        gru_out, _ = self.gru(h) # (B, L, hidden_dim * 2)

        # Base reconstruction logits per position: (B, L, 4)
        base_logits = self.reconstruct_head(gru_out)

        # Species classification: global pooled features
        avg_pool = torch.mean(gru_out, dim=1)
        max_pool, _ = torch.max(gru_out, dim=1)
        pooled = torch.cat([avg_pool, max_pool], dim=1) # (B, hidden_dim * 4)
        species_logits = self.species_head(pooled)

        return base_logits, species_logits
