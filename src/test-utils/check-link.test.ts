// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLink, UNCHECKABLE_IN_CI } from './check-link';

const ORDINARY_URL = 'https://example.test/page';
const BLOCKED_HOSTS = [...UNCHECKABLE_IN_CI].map((host) => ({ name: host, url: `https://${host}/page` }));

function stubFetch(outcome: Response | Error) {
    return vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(() => (outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome)));
}

function respondWith(status: number) {
    return stubFetch(new Response(null, { status }));
}

function throwingSkip() {
    return vi.fn((note: string): never => {
        throw new Error(`skipped: ${note}`);
    });
}

describe('checkLink', () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('passes a 2xx response without skipping', async () => {
        respondWith(200);
        const skip = throwingSkip();

        await checkLink(ORDINARY_URL, skip);

        expect(skip).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
    });

    it('fails a non-2xx response from an ordinary host', async () => {
        respondWith(404);
        const skip = throwingSkip();

        await expect(checkLink(ORDINARY_URL, skip)).rejects.toThrow(`Expected 2xx but got 404 for ${ORDINARY_URL}`);

        expect(skip).not.toHaveBeenCalled();
    });

    it.each(BLOCKED_HOSTS)('skips a non-2xx response from $name', async ({ url }) => {
        respondWith(403);
        const skip = throwingSkip();

        await expect(checkLink(url, skip)).rejects.toThrow('skipped:');

        expect(skip).toHaveBeenCalledWith(expect.stringContaining(url));
        expect(skip).toHaveBeenCalledWith(expect.stringContaining('403'));
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(url));
    });

    it.each(BLOCKED_HOSTS)('does not skip a 2xx response from $name', async ({ url }) => {
        respondWith(200);
        const skip = throwingSkip();

        await checkLink(url, skip);

        expect(skip).not.toHaveBeenCalled();
    });

    it('skips a request that times out', async () => {
        stubFetch(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
        const skip = throwingSkip();

        await expect(checkLink(ORDINARY_URL, skip)).rejects.toThrow('skipped:');

        expect(skip).toHaveBeenCalledWith(expect.stringContaining(ORDINARY_URL));
        expect(skip).toHaveBeenCalledWith(expect.stringContaining('timed out'));
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(ORDINARY_URL));
    });

    it('rethrows a network error that is not a timeout', async () => {
        stubFetch(new TypeError('fetch failed'));
        const skip = throwingSkip();

        await expect(checkLink(ORDINARY_URL, skip)).rejects.toThrow('fetch failed');

        expect(skip).not.toHaveBeenCalled();
    });

    it('sends a GET request that can be aborted on timeout', async () => {
        const fetchSpy = respondWith(200);

        await checkLink(ORDINARY_URL, throwingSkip());

        expect(fetchSpy).toHaveBeenCalledWith(
            ORDINARY_URL,
            expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) }),
        );
    });
});
