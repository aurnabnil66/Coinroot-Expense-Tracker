<!--
What's new in the next release, for people using the app (not a list of pull requests).
Name each feature in bold, then hint at what it makes possible rather than how it works.
Don't name specific savings products or banks: say "savings".
`bun run release` publishes the text under "## <version>" as the GitHub Release's "What's new",
and stops before building if there's no heading for the version in app.json.
Before a release: change the heading to the new version, replace the text, commit, then release.
Keep only the newest version here; older notes stay on GitHub Releases.
-->

## 1.1.0

Savings that start from the money you already have, an easier way to sign in, and more say over what happens to your records.

### New features and changes

- **Open savings from an account**: when you open a savings account, move money into it straight from a bank account, cash or a mobile wallet. That account goes down by the same amount, and nothing counts as spending. Already saving somewhere? Choose **Standalone** and enter what's there today.
- **Add money to savings**: every savings account has an **Add money** button for the next installment.
- **Continue with Google**: sign in or create your account with the Google account already on your phone. If you signed up with the same email before, you land in that same account, with all your records.
- **Delete an account**: remove a bank account, cash, wallet or savings account you no longer use, together with its entries. You're told exactly what goes first, and you can archive it instead to keep its history.
- **Your records, your choice**: anything you recorded before signing in can come with you into your account. Coinroot asks first:
  - **Add to account**: your records join your account and sync to your other phones. If an account with the same name is already there (say, "Cash"), choose **Merge** to make them one, or **Keep both**.
  - **Don't add**: remove them from this phone and use your account's records instead, or log out and keep them here, profile included.
- **Logging out** now takes you back to the start screen with a clean phone, while your records stay safe in your account and come back when you log in again.

### Fixes and improvements

- Lists that slide up from the bottom (choosing an account or a category, "+ New category") no longer hide behind Android's navigation buttons.
- If some changes haven't reached your account yet when you log out (for example, you're offline), Coinroot warns you before anything is removed.
- An account with your Google name gets a nickname from it, so you're greeted by name straight away.
