// OK
import { WalletCard } from "../modules/wallets/client";
// VIOLATION module-private-from-outside
import { s } from "../modules/wallets/service";
export default function Page() { return [WalletCard, s]; }
