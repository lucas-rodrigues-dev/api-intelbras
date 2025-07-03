const fetch = require('node-fetch');
const crypto = require('crypto');

// A função makeCameraRequest
const makeCameraRequest = async (method, url) => {
  const options = {
    method: method.toUpperCase(),
    headers: { 'User-Agent': 'PostmanRuntime/7.39.0' }
  };

  const initialRes = await fetch(url, options);
  if (initialRes.status !== 401) return initialRes;

  const authHeader = initialRes.headers.get('www-authenticate');
  if (!authHeader) throw new Error('Servidor não retornou desafio Digest.');

  const parseAuthHeader = (header) => {
    const result = {};
    header.replace(/(\w+)="([^"]*)"/g, (_, key, value) => { result[key] = value; });
    return result;
  };

  const digestParams = parseAuthHeader(authHeader);
  const { realm, nonce, qop, opaque } = digestParams;
  const uri = new URL(url).pathname + new URL(url).search;
  const nc = '00000001';
  const cnonce = crypto.randomBytes(16).toString('hex');
  const md5 = (str) => crypto.createHash('md5').update(str).digest('hex');

  const HA1 = md5(`${process.env.CAMERA_USER}:${realm}:${process.env.CAMERA_PASSWORD}`);
  const HA2 = md5(`${options.method}:${uri}`);
  const responseHash = md5(`${HA1}:${nonce}:${nc}:${cnonce}:${qop}:${HA2}`);

  options.headers['Authorization'] = `Digest username="${process.env.CAMERA_USER}", realm="${realm}", nonce="${nonce}", uri="${uri}", qop=${qop}, nc=${nc}, cnonce="${cnonce}", response="${responseHash}", opaque="${opaque}"`;

  const finalRes = await fetch(url, options);
  if (!finalRes.ok) throw new Error(`Autenticação final falhou com status ${finalRes.status}`);

  return finalRes;
};

module.exports = { makeCameraRequest };
