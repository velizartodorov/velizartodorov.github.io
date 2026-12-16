import { expect } from 'vitest';

const REQUEST_TIMEOUT_MS = 10_000;

// Hosts that refuse GitHub Actions' shared IP ranges outright (a 403 WAF block, or a 429 rate
// limit hit by the whole range) even though the link works fine for real users. Verified
// manually. This is an IP/ASN-level block, so retries don't help — warn instead of failing
// the build.
export const UNCHECKABLE_IN_CI = new Set(['www.elo.com', 'outletpc.bg', 'www.vlaanderen.be', 'web.archive.org']);

export type SkipTest = (note: string) => never;

function isTimeout(error: unknown): boolean {
    return error instanceof Error && error.name === 'TimeoutError';
}

function skipLink(url: string, reason: string, skip: SkipTest): never {
    console.warn(`${url} ${reason} — skipping assertion`);
    return skip(`${url} ${reason}`);
}

async function fetchOrSkipOnTimeout(url: string, skip: SkipTest): Promise<Response> {
    try {
        return await fetch(url, {
            method: 'GET',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: {
                'User-Agent': 'Mozilla/5.0 link-checker',
                Accept: 'text/html,application/xhtml+xml,*/*',
            },
        });
    } catch (error) {
        if (!isTimeout(error)) throw error;
        return skipLink(url, `timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, skip);
    }
}

export async function checkLink(url: string, skip: SkipTest): Promise<void> {
    const response = await fetchOrSkipOnTimeout(url, skip);
    if (!response.ok && UNCHECKABLE_IN_CI.has(new URL(url).hostname)) {
        skipLink(url, `returned ${response.status}, but this host is known to block CI traffic`, skip);
    }
    expect(response.ok, `Expected 2xx but got ${response.status} for ${url}`).toBe(true);
}
