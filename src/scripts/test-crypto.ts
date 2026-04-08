import 'dotenv/config';
import { encrypt, decrypt } from '../lib/crypto.js';

const original = 'test-refresh-token-value-12345';
const encrypted = encrypt(original);
console.log('Encrypted:', encrypted);

const decrypted = decrypt(encrypted);
console.log('Decrypted:', decrypted);
console.assert(decrypted === original, 'Round-trip failed!');
console.log('Round-trip OK');
