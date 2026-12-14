import type { Pigment } from '@/components/ui/pigment';
import type { UpiClaimStatus } from '@/lib/direct-upi';

/** One fixed meaning per pigment (DESIGN.md): a waiting claim = act on this. */
export const CLAIM_PIGMENT: Record<UpiClaimStatus, Pigment> = {
    AWAITING_UTR: 'neutral',
    PENDING: 'attn',
    APPROVED: 'success',
    REJECTED: 'danger',
    CANCELLED: 'neutral',
    EXPIRED: 'neutral',
};
