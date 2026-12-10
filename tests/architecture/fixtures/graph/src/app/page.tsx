// OK
import { WalletCard } from "../features/wallets/client";
// VIOLATION feature-private-from-outside
import { s } from "../features/wallets/service";
export default function Page() { return [WalletCard, s]; }
