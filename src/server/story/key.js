// Job seekers refer to an employer by a public key, not by the account id (listings never expose account ids).
import { createHash } from 'node:crypto';
export const employerKey = userId => createHash('sha256').update(`employer:${userId}`).digest('base64url').slice(0, 22);
