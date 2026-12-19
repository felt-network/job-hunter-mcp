import { Buffer } from 'buffer'

const plain = Buffer.prototype.toString
Buffer.prototype.toString = function (as, ...rest) {
  return as === 'base64url' ? plain.call(this, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : plain.call(this, as, ...rest)
}
export { Buffer }
