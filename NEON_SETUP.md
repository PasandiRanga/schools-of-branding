# Going live with Neon

The site now has two live parts: the home page and the admin area (`/admin`). Data is stored in Neon. Passwords below go only into Vercel or your own `.env.local`. Never put them in the code or in a chat.

## 1. Create the Neon database (free)

1. Sign up at https://neon.com and create a project. Choose the region closest to Sri Lanka (Singapore or Mumbai, whichever is offered).
2. Press **Connect** and copy the connection string. It starts with `postgresql://`.

The tables are created automatically the first time the site connects.

## 2. Create a Gmail app password (for pass emails)

1. Use the business Gmail account and turn on 2-Step Verification.
2. Open https://myaccount.google.com/apppasswords, create one called "Schools of Branding", and copy the 16 letters.

## 3. Add these in Vercel

Project > Settings > Environment Variables, for **Production**:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Neon connection string |
| `SMTP_USER` | the business Gmail address |
| `SMTP_PASS` | the 16 letter app password |
| `CONTACT_EMAIL` | optional: where contact form messages go. Without it they go to schoolsofbranding.info@gmail.com |
| `ADMIN_SETUP_CODE` | any long secret you make up, used once in step 4 |
| `SITE_URL` | `https://schools-of-branding.vercel.app` |

Then redeploy.

## 4. Create your admin account

Open `/setup` on the live site, enter the setup code, your name, email and a new password. The page closes itself after the first admin exists. This first account is the **main admin**: the only one that can remove accounts or change roles. Add admins and team members from **Admin area > Team**.

## 5. Connect Google Sheets (free, for the Export button)

1. Open https://console.cloud.google.com with the business Gmail and create a project called "Schools of Branding".
2. Search for **Google Drive API** and press **Enable**.
3. Open **Google Auth Platform**, press **Get started** and fill in the app name and email. For **Audience** choose **External**.
4. Under **Audience**, press **Publish app**. The site only asks for access to the files it makes itself, so Google doesn't need to review it.
5. Under **Clients**, press **Create client** and choose **Web application**. Under **Authorized JavaScript origins** add `https://www.schoolsofbranding.lk` and `https://schools-of-branding.vercel.app` (and `http://localhost:5173` to try it on your computer). Leave the redirect URIs empty.
6. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). The client secret is not needed.
7. In Vercel add `VITE_GOOGLE_CLIENT_ID` with that value, then redeploy.

## Day to day

1. **New event**: poster, name, date, place, price and capacity, then publish.
2. **Guests > Add guest** when someone calls: name, phone, email and what they paid (half, full or another amount).
3. Their pass is emailed. From their row you can also download it or open WhatsApp with their pass link.
4. **Check in > Launch scanner** at the door. If the QR won't scan, type the register number, the door code or the name.
5. **Team > Add someone > Team member** lets helpers add guests and check them in, for every published event. **Check in > Door staff** lets people scan passes at that one event only.

## Good to know

- Without `DATABASE_URL`, `npm run dev` runs in practice mode and saves to the `.data` folder on this computer only.
- Gmail limits how many emails an account can send per day, so send large lists over more than one day.
- To bring the other pages back, set `PAGES_ON` to `true` in `src/config.ts`. The old customer accounts and bookings in those pages still use Supabase (see `BOOKINGS_SETUP.md`).
