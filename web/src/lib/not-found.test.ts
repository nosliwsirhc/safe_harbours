import { describe, expect, it } from 'vitest';
import { isProbe } from './not-found';

describe('which "not found" answer an address gets', () => {
  it('gives a person who followed a broken link the designed page', () => {
    for (const path of ['old-campaign', 'careers/a/b', 'our-story/team', 'resources/missing/extra']) expect(isProbe(path), path).toBe(false);
  });

  it('gives a bot probing for files or system paths the plain answer', () => {
    for (const path of ['wp-login.php', '.env', 'xmlrpc.php', 'backup/site.zip', 'wp-admin/setup', 'api/nothing', 'assets/old.css']) expect(isProbe(path), path).toBe(true);
  });
});
