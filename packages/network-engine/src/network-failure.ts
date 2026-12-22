import { err, type Failure, type Result } from '@udm/contracts';

const messages = {
  PEER_MISMATCH: 'The connected endpoint does not match the selected peer.',
  TLS_FAILED: 'The TLS connection could not be verified.',
  NETWORK_FAILED: 'The network exchange failed.',
  RESPONSE_LIMIT: 'The response exceeded its allowed size.',
  UNSUPPORTED_CODING: 'The response coding is not supported.',
  REDIRECT_FORBIDDEN: 'The redirect is not permitted.',
  REDIRECT_LIMIT: 'The redirect limit was exceeded.',
  REDIRECT_LOOP: 'The redirect repeats a previous destination.',
  INVALID_ATTEMPT_POLICY: 'Invalid connection acquisition policy.',
  GRANT_DENIED: 'The connection grant is not valid for this attempt.',
  INVALID_SCOPE: 'Invalid operation destination scope.',
  POLICY_DENIED: 'The request is not authorized by destination policy.',
  DEADLINE_EXCEEDED: 'The operation deadline was exceeded.',
  CANCELLED: 'The operation was cancelled.',
  ATTEMPT_LIMIT: 'The physical attempt budget was exhausted.',
  INVALID_ADDRESS: 'Invalid numeric destination.',
  INVALID_ADDRESS_POLICY: 'Invalid destination address policy.',
  DESTINATION_DENIED: 'The destination is prohibited.',
  INVALID_DNS_ANSWER: 'Invalid resolver answer set.',
  DNS_FAILED: 'The resolver did not return a complete answer set.',
  DNS_ANSWER_LIMIT: 'The resolver answer limit was exceeded.',
  UNSUPPORTED_ADDRESS_FAMILY: 'The destination address family is not qualified.',
} as const;

export type NetworkPolicyErrorCode = keyof typeof messages;
export type NetworkPolicyFailure = Failure<NetworkPolicyErrorCode>;

export function deny(code: NetworkPolicyErrorCode): Result<never, NetworkPolicyFailure> {
  return err(Object.freeze({ code, message: messages[code], retryable: false }));
}
