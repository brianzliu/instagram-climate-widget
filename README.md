<p align="center">
  <img src="public/touch-grass-logo.png" width="128" alt="">
</p>

<h1 align="center">Touch Grass</h1>

<p align="center"><strong>A climate journal that starts on Instagram.</strong></p>

<p align="center">
  <a href="#try-the-demo">Try the demo</a> ·
  <a href="#install-the-extension">Install the extension</a> ·
  <a href="#scan-review-recap">See how it works</a> ·
  <a href="#privacy-and-limits">Privacy and limits</a>
</p>

Touch Grass looks for climate-friendly actions and moments of connection with nature in Instagram posts. Review the suggestions, save actions you confirm, and see how your journal grows over time.

![Touch Grass Overview with logged actions, a day streak, and a monthly activity chart. The demo banner identifies these as fictional actions.](docs/readme/overview.png)

## Try the demo

You'll need Node.js 22.9 or newer. Run these commands, then open [the local dashboard](http://127.0.0.1:5173).

```sh
npm ci
npm run dev
```

The demo opens with fictional actions ready to explore. Try **Climate Wrapped** for a recap or **Start my journal** for an empty personal journal. The demo runs without an Instagram sign-in or API key.

## Install the extension

From a fresh checkout:

```sh
npm ci
cp .env.example .env
npm run build
```

For new scans, set `OPENROUTER_API_KEY` and your image-capable model in `.env`. Run `npm run api` and keep it running while you scan. The key stays in the loopback backend.

- **Zen and Firefox.** Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. Enable the extension's Instagram access if prompted. Load it again after a browser restart. The release XPI is unsigned.
- **Comet and Chromium.** Open `chrome://extensions`, enable developer mode, and load the entire `dist/chromium` folder as an unpacked extension.

Version 0.5 retains the original Firefox add-on ID and storage keys. Reload the same installed extension to keep your journal.

## Scan, review, recap

<p align="center">
  <img src="docs/readme/widget.png" width="356" alt="Touch Grass widget showing dated observations from a fictional Instagram profile.">
</p>

*The extension widget on a fictional profile with simulated scan results.*

1. Open an Instagram profile. Click **Scan posts** beside the profile photo. Touch Grass checks up to 10 accessible grid posts, including pins, with a limit of five photos per post and 50 per scan. The scan sends new or edited posts' compressed photos and captions to OpenRouter. Carousel collection advances the post slides and selects the largest allowed Instagram image URL from each photo’s srcset when available. Restricted posts, unloaded slides, or changed carousel controls can leave fewer than five photos available. Images are compressed before analysis; videos contribute covers only.
2. Look for checkmarks on scanned tiles. A visible grid change clears the checkmark. Opening a previously scanned post can also reveal an edited caption. **Scan for changes** compares the readable caption and media identifiers before reusing the old finding. Unchanged posts can reuse their finding and fetch any missing photo previews.
3. The widget lists actions by post date. Click **Saved to journal** to open **Instagram observations**. Click the thumbnail on a journal or Community card to see previews of the photos collected for that post. The extension keeps compressed previews in a limited local cache and prioritizes newer scans. Rescan older posts to add previews when Instagram supplies the photos. Observations stay separate from your personal actions and recap.
4. Open **Climate Wrapped** and choose **Day**, **Week**, or **Month**. Each selection opens the most recently completed period in your local time. Weeks start Monday. A recap appears after the period closes if it contains at least one logged action. Select an active day to explore what you logged, or save the recap as an image. Recaps count recorded actions, with no emissions estimate.

Use **Widget size** (⤢) beside the close button to switch between **Standard**, **Large**, and **Extra large**. Larger sizes increase the text and the space for scan results. The widget fits the available width and remembers the setting in this browser.

The extension and web app use separate browser storage. To move logged actions to the web app, export your personal journal JSON in **Settings & data**, then choose **Import personal actions** in the web app. Scan evidence stays in the original journal.

## Compare your actions with climate facts

**Your actions in context** appears in Overview, Journal, and Climate Wrapped. It uses only the actions you logged in the selected period. Built-in actions link to relevant sources automatically. Use the chart icon on a journal entry to change its comparison or choose a fact for a custom action.

Enter an optional one-way distance when logging a trip. The chart compares the share of your measured trips under three miles with the U.S. share from 2021. Trips with no distance still count as actions. They are excluded from the distance comparison. The food, recycling, and electronics charts show published findings alongside your own action count. Your journal does not estimate emissions for those actions.

Sources and study years appear below each chart. Distances and comparison choices stay with your private journal. They are included if you export your journal and are preserved when you import those actions.

## Add your own photos and actions

In your personal journal, choose **Log an action**, describe what you did, and attach up to two photos if you like. Switch out of the fictional demo before adding photos. Attachments are resized in your browser and saved with the action on this device. Exporting the journal includes its attachments. Browser storage limits can restrict the number of photos you can keep.

In **Journal**, choose **Scan photo gallery** and select photos from your device. On macOS with Swift installed and `npm run api` running, Apple Vision looks for recognizable subjects and text on your computer. Otherwise, the scan uses filenames and available capture dates. Review the suggestions, choose which actions you took, and adjust dates before saving. You can keep the selected photos as attachments. Gallery scans do not need an OpenRouter key.

For a private nudge, open **Journal → Changes to try**, choose one thing you could do differently, and save a plan. Instagram findings that suggest an alternative also link to this feature. **I tried it** lets you record the action you actually took. Completed changes count toward your journal and appear in Climate Wrapped.

## Compare scanned Instagram profiles

![Animated Community comparison showing bars fill for three fictional profiles. Rows compare posts checked, coastal views, sunsets, greenery, wildlife, and walking.](docs/readme/community.gif)

*Fictional profiles and scan results. [View the still image](docs/readme/community.png).*

Open **My Instagram profile** at the bottom of the sidebar and enter your handle. This is a local preference and requires no sign-in or account verification. Scan your profile and up to two peers, then select the peers in **Community** under **Compare profiles**. The bars count scanned posts or Highlights that mention or depict each activity or photo theme. **Posts checked** shows how large a sample each profile contributes. The reactions you add are private to your journal. Use the extension dashboard to compare its scans.

Overview shows the longest run of consecutive days with a journal action in the selected period.

## Make a pie chart PNG

Open **Settings → Pie chart generator** in Touch Grass, or run `npm run dev` and visit `http://127.0.0.1:5173/pie-chart.html`. Edit the example categories, colors, and values, then choose **Download PNG**. The generator converts counts or percentages to shares of their total and draws the PNG in your browser.

The editor supports up to 12 categories. Zero values and slices too small to label appear in the legend. Exported images have a cream background and the example chart exports at 1968 × 1044 pixels. Longer labels and more categories can increase the image dimensions. Save the PNG before closing the page if you want to keep the chart.

## Host the optional photo-sharing service

The community server serves the web app and its public board API. Run a single Node process with a persistent cloud disk mounted at `TOUCH_GRASS_DATA_DIR`, behind an HTTPS reverse proxy. The data is stored on that disk across restarts. The community process needs no OpenRouter credentials.

1. Run `npm ci` and `npm run build` on the host, or deploy the repository with the built `dist/app` directory.
2. Configure the community process with `TOUCH_GRASS_DATA_DIR` and `TOUCH_GRASS_PUBLISHERS`. The latter is a JSON object mapping each approved lowercase community handle to a unique, random access key of at least 32 characters. Give each member their own key. Verify ownership before provisioning a handle connected to an Instagram profile. Configure `PORT` and `TOUCH_GRASS_BIND` to match the deployment.
3. Start it with `npm run community`. Use the service’s HTTPS origin when configuring an extension installation.
4. On each installation with the local analysis backend, set `TOUCH_GRASS_COMMUNITY_URL` to the site's HTTPS origin. To let that person publish, also set the provisioned `TOUCH_GRASS_SHARE_PROFILE` and `TOUCH_GRASS_SHARE_TOKEN`. Restart `npm run api`. Readers need no credential.

A provisioned publisher can scan their own profile and choose **Review & share photos**. Select each post to share, check the displayed photos, and edit the action description before publishing. Shared photos, action descriptions, dates where available, and original post links are public. Captions, private notes, and unselected photos are excluded. The board retains up to 20 recently shared posts per profile and 100 comments per post. **Settings & data → Test connection → Remove shared posts** removes the shared profile and photos from the server. Copies previously saved by visitors may still exist.

Installed extensions show a summary of shared actions on the profile's Touch Grass button on hover or keyboard focus. The summary reflects the last publication. Scanning checks the source revision before using an owner-reviewed result in place of a new model request.

## Privacy and limits

- Your journal, private plans, and scan evidence stay in the browser. A scan sends only the new or changed items selected by the workflow to the configured OpenRouter model. The backend requests providers with data collection disabled. Provider terms still apply. Publishing to the gallery is a separate, explicit export.
- Instagram does not expose an authoritative edit version on every grid tile. A caption-only change can leave a last-scan checkmark in place until the caption is visible or you scan for changes. Captions unavailable from a post heading and unreadable media limit cache reuse. Community posts remain as last published until the owner updates or removes them.
- The scan uses rendered Instagram pages and does not bypass access restrictions. Instagram layout changes, language settings, pins, and private profiles can affect coverage. Videos contribute cover frames only.
- Model suggestions need human review. They describe what appears in a limited sample and do not establish a person's behavior, values, or footprint.
- Recaps are available in the app when you open it. This version does not send notifications or sync private journals.

## Verify and package

```sh
npm run package    # Unit/integration tests, both builds, ZIP/XPI and checksums
npm run test:e2e   # Browser tests with synthetic profiles and mocked model responses
```

To include the extension smoke test, use a Playwright Chromium-for-testing executable with `EVERGREEN_EXTENSION_BROWSER` or install Chromium for the current Playwright version. See [validation notes](docs/VALIDATION.md) for the live checks still needed.
