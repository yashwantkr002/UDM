import { err, type Failure, type Result } from '@udm/contracts';

const messages = {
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
