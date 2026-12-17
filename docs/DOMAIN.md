# Domain model · Open Finance

The business rules every feature must respect. Feature layout and import rules are in [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Workspaces and members

- **A workspace is the tenant.** Every table that holds user data has `workspace_id`.
- A user can belong to **many workspaces**. The active one is chosen in the UI and re-checked on every request.
- A workspace has a **default currency**, one of the seven supported currencies (`USD`, `EUR`, `BRL`, `GBP`, `JPY`, `CAD`, `AUD`, listed in `src/lib/money/currencies.ts`), `BRL` when none is chosen. Totals and new wallets use it. It is a setting: changing it never converts or rewrites any amount.
- Each membership has a **role**:

| Role | Can |
|---|---|
| `owner` | everything, including billing, deleting the workspace and granting `owner` |
| `admin` | manage members (except owners) and all family data |
| `viewer` | read family data; manage only their own individual data |

- A workspace always has at least one owner.

## Individual and family context

- Each wallet has a **scope**:
  - `individual`: only the member who owns it (`owner_member_id`) sees the wallet and its transactions.
  - `family`: every member of the workspace sees it.
- Transactions, budgets and goals inherit visibility from the wallet they belong to.
- **Reports run in a context:**
  - `me`: my individual wallets + the family wallets.
  - `family`: the family wallets only.
- RLS enforces scope with `can_see_wallet(wallet_id)`, so another member's individual data is never returned, even by a buggy query.

## Wallets

| Kind | What it is | Counts as money in hand? |
|---|---|---|
| `bank_account` | checking/savings account, cash | **yes** |
| `credit_card` | groups purchases into invoices (statements) by closing day and due day | no |
| `investment` | holds invested money | no |

## Transactions

- A transaction **always belongs to a wallet**.
- `type` is `income` or `outcome`. The amount is always positive, in integer minor units, with a currency code.
- `due_date` is optional. A transaction with a due date can be pending (a bill) until it is paid.
- A transaction can be **recurring**. A `recurrences` rule describes it, and an Inngest job creates the upcoming occurrences.

## Money rules

1. **Money in hand comes from bank accounts only.** Card and investment transactions never change it.
   - Example: the bank account has $3,000 and I spend $300 on the credit card. The bank still shows $3,000 until I pay the invoice.
2. **Paying a card invoice** is an `outcome` on the bank account wallet, linked to the card wallet and its statement.
3. **Moving money to or from an investment** is a transaction on the bank account wallet, linked to the investment wallet:
   - investing: `outcome` on the bank account;
   - redeeming: `income` on the bank account.
4. These linked transactions are **internal movements**. Spending reports and budgets **exclude** them, so the $300 is not counted twice (once as the purchase, again as the invoice payment).
5. **Spending** = outcomes on bank and card wallets, excluding internal movements. A card purchase counts on its **purchase date**.
6. **Investment balance** = money invested − money redeemed + the investment wallet's own transactions (for example, yield).
7. **Never use floats for money.** Store `bigint` minor units + ISO 4217 currency; format only in the UI. Minor units follow the currency's ISO 4217 digits: two for every supported currency except `JPY`, which has none (an amount of `1234` in `JPY` is ¥1,234).
