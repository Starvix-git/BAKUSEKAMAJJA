# Setting up photo, fryer, and video uploads

The website is static, so uploads need a storage account. This setup uses Supabase for private admin sign-in, fryer listings, and public farm photos. Videos are added as YouTube links so they do not make the website slow.

## One-time setup

1. Create a project at [Supabase](https://supabase.com/) and wait for it to finish setting up.
2. In the Supabase dashboard, open **SQL Editor**, create a query, paste in `supabase-setup.sql`, and run it.
3. In **Authentication → Users**, create your own user with your email and a strong password. Do not share your password.
4. In SQL Editor, add your email in lowercase as the farm admin. Replace the example email with the email used for your Supabase user:

   ```sql
   insert into public.farm_admins (email) values ('you@example.com');
   ```

   Keep public sign-ups disabled in Supabase Authentication settings. Only an email in `farm_admins` can upload or change site content.
5. In **Project Settings → API**, copy the **Project URL** and the **anon/public key** (sometimes called the publishable key). Put those two values in `supabase-config.js`. Never put a `service_role` or secret key in this website.
6. Publish the whole website folder to your web host. Keep the `images` folder alongside the HTML files; it contains the site's photos and logo. Also keep `admin.html`, `admin.js`, `public-media.js`, `supabase-config.js`, and `BF.css` with the rest of the site.

## Adding content

1. Visit `your-website-address/admin.html` and sign in with the admin account.
2. To list fryer chickens, enter a name, optional UGX price and details, choose a photo, and select **Publish fryer listing**. The listing appears in the homepage Fryer chickens section.
3. To add a photo, choose **Upload photo**. Tick the homepage slideshow box if you want it to appear there too. Photos also appear in the gallery.
4. To add a video, upload it to YouTube (choose **Unlisted** if you do not want it publicly searchable), copy its share link, and paste the link into **Add a YouTube video**. It will appear in the gallery.
5. Use **Delete** beside an item in the dashboard to remove it from the site.

Images must be JPG, PNG, or WebP and no larger than 8 MB. Photos on the site are publicly viewable; only the approved admin email can upload or delete them. The dashboard does not store or upload video files itself—it embeds videos hosted on YouTube.