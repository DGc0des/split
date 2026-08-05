# SplitApp 💸

A mobile app (Expo / React Native) for splitting bills with friends. Create a group for a
trip, a house, or a dinner; add expenses as they happen; and let the app work out exactly
who should pay whom to settle up.

Data is shared through [Supabase](https://supabase.com) — everyone in a group sees the
same expenses live on their own phone.

## Features

- **Add people without the app** — type in a name and that person becomes a full
  participant: they can pay for bills, owe shares, and appear in the settle-up plan. They
  never need an account, an invite, or a phone. You keep track on their behalf.
- **Groups with invite codes** — or share the group's 6-character code and friends join
  from their own account, adding expenses themselves.
- **Expenses (bills)** — record what was paid, who paid it, and who it should be split
  between. Split equally or enter custom amounts per person.
- **Payments** — record direct money transfers ("Maria already gave Dimitris €20"), which
  count against what people owe.
- **Balances** — see per person whether they owe money or get money back.
- **Settle up** — the app computes the *fewest* transfers that settle the whole group,
  e.g. "Kostas pays Maria €12.50", with one tap to record a transfer as done.
- **Live sync** — changes by other members appear via Supabase Realtime.

## Setup (one time, ~10 minutes)

### 1. Create the Supabase backend

1. Go to [supabase.com](https://supabase.com), sign up (free) and create a new project.
2. In the project dashboard open **SQL Editor → New query**, paste the entire contents of
   [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. This creates all
   tables, security rules and helper functions.

   **Already ran an older version of `schema.sql`?** Don't run it again — run the
   migrations in `supabase/` in order instead. Each runs in a single transaction, so if
   anything fails nothing is applied:

   - [`migrate-01-guest-members.sql`](supabase/migrate-01-guest-members.sql) — adds
     support for people without accounts, keeping existing groups and expenses.
   - [`migrate-02-deferrable-member-fks.sql`](supabase/migrate-02-deferrable-member-fks.sql)
     — lets a whole group be deleted again.
3. **Turn off email confirmation** in **Authentication → Sign In / Providers → Email** →
   uncheck "Confirm email". Do this before creating accounts.

   With it on, every sign-up has to be confirmed from a real inbox, and Supabase's
   built-in mail service allows only a couple of messages per hour on the free tier — so
   after a few attempts sign-ups start failing with `email rate limit exceeded`. Turning
   it off lets you create test accounts instantly. (Turn it back on before letting real
   users in, or plug in your own SMTP provider.)

### 2. Configure the app

1. Copy `.env.example` to `.env`.
2. In the Supabase dashboard, open **Project Settings**:
   - **Data API** → copy the **Project URL** into `EXPO_PUBLIC_SUPABASE_URL`
   - **API Keys** → copy the **anon / publishable** key into `EXPO_PUBLIC_SUPABASE_ANON_KEY`

### 3. Run it

```bash
npm install
npx expo start
```

Scan the QR code with the [Expo Go](https://expo.dev/go) app on your phone (or press `i` /
`a` for an iOS simulator / Android emulator, `w` for the browser).

To try the multi-user flow, sign up with two different emails on two devices (or a phone +
the web build), create a group on one, and join it with the invite code on the other.

## ⚠️ Expo SDK version — do not upgrade casually

This project is pinned to **Expo SDK 54** on purpose.

Expo Go on the App Store and Play Store only ever supports **one** SDK version, and newer
Expo Go builds have been stuck in Apple's review queue — SDK 54 is the newest version you
can actually install from the stores. A project built on SDK 55/56/57 will simply refuse
to open in the Expo Go you can download today.

So if you run `npx expo install expo@latest` or scaffold with a newer SDK, the app will
stop opening on your phone. Check what the store version supports at
[expo.dev/go](https://expo.dev/go) before upgrading.

When you do want a newer SDK (or any native library Expo Go doesn't bundle), switch to a
**development build** — your own build of the app shell, which is not tied to Expo Go:

```bash
npx expo install expo-dev-client
npx expo run:ios      # needs Xcode
npx expo run:android  # needs Android Studio
```

Or build in the cloud without local toolchains via [EAS](https://docs.expo.dev/develop/development-builds/create-a-build/):
`npx eas-cli build --profile development --platform ios`.

## Two kinds of people in a group

A group's member list holds two kinds of participant, and the splitting logic treats them
identically:

| | Added by name ("guest") | Joined with the invite code |
|---|---|---|
| Needs an account | No | Yes |
| Can pay for a bill | Yes | Yes |
| Owes a share | Yes | Yes |
| Appears in settle-up | Yes | Yes |
| Adds expenses themselves | No — you do it for them | Yes, from their own phone |
| Can be renamed or removed | Yes, by any member | No — they leave on their own |

This works because expenses and payments reference the **group member** row, not a user
account. Open a group and tap **People** to add someone by name.

Someone added by name cannot later be merged into an account that joins with the code —
they would appear twice. If you expect someone to install the app, invite them with the
code from the start.

## How the math works

All amounts are handled as integer cents to avoid floating-point errors.

- Every expense increases the payer's balance by the full amount and decreases each
  participant's balance by their share. Equal splits distribute leftover cents so shares
  always sum exactly to the total.
- Every recorded payment increases the payer's balance and decreases the receiver's.
- A positive balance means the group owes you; negative means you owe the group.
- "Settle up" greedily matches the biggest debtor with the biggest creditor, which settles
  n people in at most n − 1 transfers. The logic lives in
  [`src/lib/balances.ts`](src/lib/balances.ts).

## Project structure

```
src/
  app/                 # screens (expo-router file-based routing)
    (auth)/            # sign in / sign up
    (main)/            # groups list, group detail, add expense, add payment
  components/ui.tsx    # shared buttons, cards, inputs, avatars
  constants/theme.ts   # colors & spacing
  context/auth.tsx     # Supabase session provider
  lib/                 # supabase client, money math, balances, data hooks
supabase/schema.sql    # full database schema + row-level security
```

## Security model

Supabase Row Level Security enforces that users can only see and modify data in groups
they belong to. Joining a group is only possible through the invite-code function, and
profiles are created automatically on sign-up by a database trigger.
