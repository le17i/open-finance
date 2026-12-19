-- ADR-0003 phase 1: the supported currencies (BR-7). Mirrors SUPPORTED_CURRENCIES in
-- src/lib/money/currencies.ts; src/features/workspaces/currency-storage.int.test.ts
-- fails when the two lists differ. Upper case only: 'usd' is rejected.

create domain public.currency_code as text
  check (value in ('USD', 'EUR', 'BRL', 'GBP', 'JPY', 'CAD', 'AUD'));
