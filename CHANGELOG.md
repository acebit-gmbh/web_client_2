# Version history

What is new in each release of the Password Depot Web Client. Features marked *Server 20.0.0+* need Password Depot Server 20.0.0 or later; with an earlier server the web client works as before and does not show them.

## 2.1.0

### Entries

- **One-time codes.** An entry shows its current one-time code on request, with a countdown, and a copied code is cleared from the clipboard after 20 seconds. The entry form sets, replaces or removes the secret, typed or pasted as an `otpauth://` link. *Server 20.0.0+*
- **Icons.** Entries and folders show the icons stored in their database. The entry form has an icon picker with the standard icons, the icons of the database and the upload of a new picture. *Server 20.0.0+*
- **Categories.** The entry form has a category field that suggests the database's own categories; a new value creates a new category. *Server 20.0.0+*
- **Custom fields.** Every entry type shows its own custom fields below its values, and secret fields stay masked until they are revealed. *Server 20.0.0+*
- **Certificates and encrypted files.** Certificate entries show their details, and their public and private parts are uploaded and downloaded separately. Encrypted file entries show and edit their password and the references to their files; the files themselves stay on the computer that holds them. *Server 20.0.0+*
- **Warnings before access.** A warning set on an entry in the Windows client is shown before the entry opens and before its web address is opened from the list. A warning that asks for confirmation goes on only after *Continue*. *Server 20.0.0+*
- **A reason when your administrator asks for one.** Where a database asks for a reason before a password or another protected value is used, opening an entry and showing its one-time code ask for the reason first; where it asks for one before anything is deleted, the confirmation of deleting an entry or a folder, of deleting an item for good and of emptying the recycle bin asks for it. The server records the reason with the action. *Server 20.0.0+*
- **Second passwords.** An entry protected by a second password from an earlier version of Password Depot asks for it and then opens, with its file and one-time code. Where the server does not open or change such an entry, the web client says so in plain words. *Server 20.0.0+*
- **Dates and numbers in your language.** Dates, yes/no fields and decimal values are shown in the language of the web client, and an expiry date counts as a whole calendar day.
- **Folder contents at a glance.** Folder rows in the entry list show how many entries and folders they hold. *Server 20.0.0+*
- **Search results with their folder.** Each search result names the folder it lies in. *Server 20.0.0+*

### Recycle bin

- **Deleted items can be restored.** Deleting an entry or folder moves it to the database's recycle bin, and the confirmation says so. The sidebar opens the bin, where an item can be restored or deleted for good and the bin can be emptied. *Server 20.0.0+*

### Sign-in

- **New password before the vault opens.** An account that must change its password is asked for a new one right after signing in, and may sign out instead.
- **Clear sign-in messages.** An account that is already signed in elsewhere, a sign-in method that is turned off on the server and a server that refuses every request are each explained in plain words instead of a general error. *Server 20.0.0+*
- **Sign-ins name the web client.** Every sign-in tells the server that it comes from the web client, so the server's policy on allowed client platforms applies to it. *Server 20.0.0+*

### Maintenance

- **Updated libraries.** The libraries the web client is built with are updated, and `npm audit` reports no known vulnerabilities.

## 2.0.0

The first public release: Password Depot in the browser, through the REST API v2.0 of Password Depot Server.

- **Vault.** A folder tree, a sortable entry list and a detail panel. Entries and folders are created, edited, moved and deleted, documents of up to 64 MB are uploaded and downloaded, and a full-text search finds entries.
- **Entry types.** Password, credit card, license, identity, information, banking, document, RDP, PuTTY, TeamViewer, custom and passkey entries.
- **Sign-in.** User name and password, domain sign-in, Windows single sign-on, passkeys, OpenID Connect and Azure AD, each with two-factor authentication. Passkeys are registered and managed in the user profile, which also changes the password.
- **Second passwords.** Entries and folders protected by a second password ask for it once per session.
- **Security options.** The session ends after 10 minutes without server activity, with a warning before. An auto-lock signs out after a set time without input, copied values are cleared from the clipboard, and signing out in one tab signs out every tab.
- **Languages and layouts.** English, German, French, Spanish and Dutch; light, dark or the system's theme; desktop, tablet and mobile layouts.
