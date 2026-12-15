/**
 * Reads the UTR (the 12-digit UPI reference) from a payment's success
 * screen: a screenshot the parent picks, or a camera photo of another
 * phone. Text recognition runs on the device (tesseract.js, loaded only
 * when used), so the picture never leaves the phone. The result only fills
 * the UTR box for the parent to check; it is never proof of payment, which
 * staff still confirm against the bank.
 */

/** Words UPI apps print next to the UTR (PhonePe, GPay, Paytm, BHIM, banks). */
const UTR_LABEL = /\b(utr|rrn|upi\s*ref|ref\.?\s*no|reference|upi\s*transaction\s*id|transaction\s*id|txn\s*id|bank\s*ref)/i;

export interface UtrReading {
    /** The 12-digit UTR, or null when none was found. */
    utr: string | null;
    /** More than one 12-digit number and none labelled: the parent must check. */
    unsure: boolean;
    /** Whether the expected amount appears on the screen; null when not checked. */
    amountSeen: boolean | null;
}

/**
 * Picks the UTR out of recognised text. Prefers a 12-digit number on or
 * just below a UTR-like label; digits may be split by spaces ("4321 1234
 * 5678"). Phone numbers (10 digits) and app transaction ids (letters, 20+
 * characters) never match.
 */
export function findUtr(text: string, amount?: number): UtrReading {
    const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    const found: { utr: string; labelled: boolean }[] = [];
    lines.forEach((line, i) => {
        // Letters and digits glued together (T2412…, ids) are not UTRs.
        for (const m of line.matchAll(/(?<![A-Za-z0-9])\d[\d ]{10,16}\d(?![A-Za-z0-9])/g)) {
            const digits = m[0].replace(/ /g, '');
            if (digits.length !== 12) continue;
            const labelled = UTR_LABEL.test(line) || (i > 0 && UTR_LABEL.test(lines[i - 1]));
            if (!found.some((f) => f.utr === digits)) found.push({ utr: digits, labelled });
        }
    });
    const labelled = found.filter((f) => f.labelled);
    const pick = labelled[0] ?? found[0] ?? null;
    return {
        utr: pick?.utr ?? null,
        unsure: !!pick && labelled.length !== 1 && found.length > 1,
        amountSeen: amount === undefined ? null : amountOnScreen(text, amount),
    };
}

/**
 * "₹4,500", "4500.00", "1,00,000" … any number on screen equal to `amount`.
 * Recognition often reads "₹" as a digit ("₹4,500" → "34,500"), so a number
 * is also tried without its first digit. Only decides whether to show a
 * "check the amount" hint, so erring towards "seen" is fine.
 */
function amountOnScreen(text: string, amount: number): boolean {
    const equal = (s: string) => {
        const n = Number(s.replace(/,/g, ''));
        return s !== '' && Number.isFinite(n) && Math.abs(n - amount) < 0.005;
    };
    for (const m of text.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g)) {
        if (equal(m[0]) || equal(m[0].slice(1))) return true;
    }
    return false;
}

/** Recognises the text in an image (a picked file, or a camera frame). */
export async function readText(image: Blob | HTMLCanvasElement): Promise<string> {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    try {
        const { data } = await worker.recognize(image);
        return data.text;
    } finally {
        void worker.terminate();
    }
}
