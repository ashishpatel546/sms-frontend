import QRCode from 'qrcode';
import { nativeApp } from '@/lib/native-app';

/**
 * A payment QR as a picture: shared with someone who pays for the parent
 * (WhatsApp, …), or saved and picked from the gallery in the UPI app (Scan →
 * gallery; some UPI apps allow only up to ₹2,000 that way). Paying by a
 * scanned QR works with every bank's UPI ID, whereas a UPI app opened by
 * another app ("intent") is refused for many merchant IDs (IDFC,
 * 2026-12-15) and for personal ones. The picture carries who and how much
 * under the code, so it still makes sense later.
 */
export async function upiQrPng(p: {
    link: string;
    payeeName: string;
    vpa: string;
    /** Amount as shown, e.g. "₹4,500". */
    amount: string;
    ref: string;
}): Promise<string> {
    const qr = document.createElement('canvas');
    await QRCode.toCanvas(qr, p.link, { width: 640, margin: 2, errorCorrectionLevel: 'M' });
    const pad = 40;
    const width = qr.width + pad * 2;
    const lines: { text: string; size: number; weight: number; colour: string }[] = [
        { text: p.amount, size: 56, weight: 700, colour: '#111' },
        { text: p.payeeName, size: 34, weight: 600, colour: '#111' },
        { text: p.vpa, size: 30, weight: 400, colour: '#444' },
        { text: p.ref, size: 26, weight: 400, colour: '#666' },
    ];
    const lineGap = 18;
    const textHeight = lines.reduce((h, l) => h + l.size + lineGap, 0);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = pad + textHeight + pad / 2 + qr.height + pad;
    const g = c.getContext('2d');
    if (!g) throw new Error('canvas unavailable');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.textAlign = 'center';
    g.textBaseline = 'top';
    let y = pad;
    for (const l of lines) {
        g.font = `${l.weight} ${l.size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        g.fillStyle = l.colour;
        g.fillText(l.text, width / 2, y, width - pad * 2);
        y += l.size + lineGap;
    }
    g.drawImage(qr, pad, y + pad / 2);
    return c.toDataURL('image/png');
}

/**
 * Saves a data: URL as a file. In a browser it downloads; inside our
 * Android app the bridge (sms-school-app bridge.js) catches the data: link
 * and saves the file to Downloads, where the UPI app's gallery finds it.
 */
export function saveDataUrl(dataUrl: string, fileName: string): void {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

/**
 * Shares the QR picture with a message, e.g. to a relative on WhatsApp who
 * pays for the parent and sends back the success screenshot. Inside our
 * Android app (1.2.4+) through Android's share sheet; in a browser through
 * the Web Share API. 'unsupported' when neither can share a file (older
 * app, most desktops): the caller saves it instead.
 */
export async function shareImage(
    dataUrl: string,
    fileName: string,
    text: string,
): Promise<'shared' | 'cancelled' | 'unsupported'> {
    const app = nativeApp();
    if (app) {
        if (!app.shareFile) return 'unsupported';
        app.shareFile(dataUrl, fileName, text);
        return 'shared';
    }
    try {
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], fileName, { type: blob.type || 'image/png' });
        if (!navigator.canShare?.({ files: [file] })) return 'unsupported';
        await navigator.share({ files: [file], text });
        return 'shared';
    } catch (e) {
        return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'unsupported';
    }
}

/** Copies text; false when the browser blocks the clipboard. */
export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
