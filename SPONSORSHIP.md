# Direct sponsorship

The default build is free of advertising. Local processing means visitors need a browser to run the simulator. They can keep an offline copy, so visits are a different metric from edits or exports.

The optional placement is a plain **Sponsored by** link on the camera picker and in the film guide. A direct partner such as a lab or camera retailer can buy a fixed period of visibility. A flat monthly fee works without counting people or tracking their images. For a referral arrangement, a fixed campaign URL or coupon lets the partner report conversions. Keep any compensation disclosure visible next to the link.

## Stage a campaign for your own site

1. Agree on the display name, HTTPS destination and dates with a sponsor. Confirm you control the deployment origin. Keep the source and offline copies free of campaigns. The splash screen and editor always stay free of sponsor links.
2. Save a file named `campaign.local.json` in the repository root. The file is ignored by Git. The following values illustrate the format.

```json
{
  "site": "https://film.example",
  "name": "Example Photo Lab",
  "url": "https://lab.example/film",
  "start": "2030-02-01",
  "end": "2030-03-01"
}
```

3. Replace both reserved example domains. Use the exact origin of the film site without a trailing slash. Dates are UTC. The start is inclusive and the end is exclusive. The browser checks its clock, including when a tab becomes visible again. This feature does not perform billing or verified impression reporting.
4. Run `python test_sponsor.py` and then `python sponsor.py campaign.local.json`. The latter reads the clean build and writes only `target/sponsored/index.html`. Do not put secrets in the file. Campaign values are public in this staged HTML.
5. Serve that file as the index on your chosen origin. For the official MobiCat Cloudflare configuration, preview the deployment using `npx wrangler deploy --assets ./target/sponsored --dry-run`. Use the same command without `--dry-run` for an authorized campaign. Other operators must change the Worker and hostname in the configuration first. For rollback deploy the clean `docs/` build.
6. Check the camera picker on a phone and desktop. Open **Film guide**. Both places should identify the sponsor. Check that importing a photo removes sponsor links from view, and that nothing is added to the export. The release, other origins and local files show no placement.

The sponsor supplies text and a URL. The browser contacts the sponsor only when a visitor follows the link. The app uses no external creatives, pixels, cookies or advertising SDK. No name, stock choice, negative, photo or export data is appended to the link. Traffic estimates can come from aggregate hosting reports. They cannot establish viewable impressions. Disable host-injected analytics for this page.

## If you later use an advertising network

Keep ad scripts outside the editor and on a separate origin. A publisher site can host standalone articles with original comparisons, photography guides, author information, contact details and a privacy notice. Preserve the strict content security policy on the local photo tool.

- Check [Google’s screen-content policy](https://support.google.com/publisherpolicies/answer/11112688?hl=en) before applying. A menu or download screen alone may be unsuitable. Keep network ads away from controls, navigation, import, comparison and export.
- Review the [consent requirements for Google publishers](https://support.google.com/adsense/answer/13554020?hl=en) before serving personalized ads in the EEA, UK or Switzerland. Confirm the approved publisher account, domain, consent platform and any required ads.txt entry. No network or publisher ID is set up here.
- Use your own commercial host. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) restrict its use to run an online business or commercial software service. GitHub Pages is disabled for this project.
