# Use the web app

Read this to find your way around spareline's web app: what each page shows and what you can do
there. Open it at the address you reach spareline on, sign in with an account from
`spareline users add`, and every page updates by itself as phones change and texts arrive.

## Pages

| Page | Shows | You can |
| --- | --- | --- |
| **Phones** | Every phone spareline has seen: whether it's online, its battery, temperature and power source, and for each SIM slot the carrier, service, signal, whether mobile data is on, the number and the ICCID. A phone that hasn't allowed this host yet says what to tap. With a policy profile, each phone also shows whether its settings follow the profile. Below the phones, the recent activity: SIMs inserted, numbers linked, phones going on and offline. | See at a glance which lines are working, and what needs attention, at the top. With a profile, select **Check now** to check a phone's settings at once, or **Set up phone** to apply the profile to it after you confirm. Setting a phone up can remove apps and their data, as the profile lists. |
| **Numbers** | Every phone number, with its note, the phone and SIM slot it's in, and its service and signal. | Search by any part of a number however it's written, its note, or its phone. Edit a note, such as where you gave the number out: **Enter** saves it, and **Shift+Enter** starts a new line. |
| **A number** | One number's texts, newest first, with where its SIM sits and whether spareline read the number from the SIM or a person typed it. | Read its inbox. Enter the number if the SIM doesn't report one, or correct it if the SIM reports a wrong one, and edit its note. |
| **Messages** | Every text to every number, newest first, each with the number it went to and that number's note. | Search texts, senders, numbers and notes. |
| **Screens** | The phones that are online. | Open a phone to watch its screen live and control it with taps, swipes, scrolling and your keyboard. While the screen has focus, **Enter**, **Backspace**, **Delete**, **Tab**, **Escape**, the arrows, **Home**, **End**, **Page up** and **Page down** go to the phone, also while you hold **Ctrl**, **Alt** or **Shift**. So do letters, digits and signs, unless you hold **Ctrl** or **Alt**, and what you paste. **Ctrl+M** leaves the screen. Video needs HTTPS or `localhost`. |
| **Settings** | Your account and its API keys. On a phone, it's under **Menu**. | Change your password. Make a read-only or a full API key for a script, and revoke one. |

On a desktop, **Ctrl+B** folds the sidebar to its icons. The button at the bottom of the sidebar
switches between dark, light and your system's theme. On a phone, the theme and **Sign out** are
under **Menu**. If spareline can't reach the adb server, every page says so at the top.

A time such as "2 h ago" shows the exact date and time when you point at it, tab to it or tap it.

The web app needs Chrome 123, Firefox 121 or Safari 17.5, or newer. The live screen needs Firefox 130.

The API that the web app uses is documented at `/api/docs` on your spareline, without signing in.

## Screenshots

The screenshots show invented phones, numbers and texts from a demo run, not a real installation.
Each row shows a page on a desktop and on a phone. Select an image to see it at full size.

| Page | Desktop | Phone |
| --- | --- | --- |
| **Phones:** two of five phones online. One follows the profile, and one doesn't, is hot and has mobile data on. | [<img src="screenshots/phones.png" width="480" alt="Phones, desktop">](screenshots/phones.png) | [<img src="screenshots/phones-mobile.png" width="160" alt="Phones, phone">](screenshots/phones-mobile.png) |
| **Numbers:** each number with its note, its phone and SIM slot, and its signal. On a phone, each number is a card. | [<img src="screenshots/numbers.png" width="480" alt="Numbers, desktop">](screenshots/numbers.png) | [<img src="screenshots/numbers-mobile.png" width="160" alt="Numbers, phone">](screenshots/numbers-mobile.png) |
| **A number:** the texts one number received | [<img src="screenshots/number.png" width="480" alt="One number's texts, desktop">](screenshots/number.png) | [<img src="screenshots/number-mobile.png" width="160" alt="One number's texts, phone">](screenshots/number-mobile.png) |
| **Messages:** every text to every number, newest first | [<img src="screenshots/messages.png" width="480" alt="Messages, desktop">](screenshots/messages.png) | [<img src="screenshots/messages-mobile.png" width="160" alt="Messages, phone">](screenshots/messages-mobile.png) |
| **Messages, searched:** the texts from one sender | [<img src="screenshots/messages-search.png" width="480" alt="Messages searched for a sender, desktop">](screenshots/messages-search.png) | [<img src="screenshots/messages-search-mobile.png" width="160" alt="Messages searched for a sender, phone">](screenshots/messages-search-mobile.png) |
| **Settings:** your password and your API keys | [<img src="screenshots/settings.png" width="480" alt="Settings, desktop">](screenshots/settings.png) | [<img src="screenshots/settings-mobile.png" width="160" alt="Settings, phone">](screenshots/settings-mobile.png) |
| **Sign in** | [<img src="screenshots/sign-in.png" width="480" alt="Sign in, desktop">](screenshots/sign-in.png) | [<img src="screenshots/sign-in-mobile.png" width="160" alt="Sign in, phone">](screenshots/sign-in-mobile.png) |

The Screens page has no screenshot: its video comes from a real phone, which the demo doesn't have.
