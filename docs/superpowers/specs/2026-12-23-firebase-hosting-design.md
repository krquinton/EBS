# Paglipat ng EBS sa Firebase Hosting

**Status:** approved ng owner noong 2026-12-23, manual ang publish. Wala pang binago sa live.

## Layunin
Ilipat ang website ng EBS mula GitHub Pages papuntang `https://ebsuzara.web.app`, nang ₱0 at walang biniling domain. Mananatili sa GitHub ang code. Hindi gagalaw ang database, users at Firestore rules.

## Approaches
- **Firebase Hosting (pinili ng owner):** iisang project at login sa database; may hangganan ang free plan.
- **Cloudflare:** walang limit sa static files, pero dagdag na account, tool at login domain.
- **Netlify:** madali, pero hanggang 20 publish lang kada buwan.

## Ang babaguhin
1. `firebase.json`: magdagdag ng `hosting` na ang folder ay `ebs`, hindi kasama ang `firestore.rules` at mga nakatagong file, at may `Cache-Control: no-cache` para laging tinitingnan ng browser kung may bagong version.
2. Walang babaguhin sa app. Relative ang mga path at kasama na sa Firebase ang login domain.
3. Publish: `firebase deploy --only hosting --project ebsuzara`. Laging may `--only hosting` para hindi masama ang rules at indexes.

## Paglipat
1. Subukan muna sa localhost gamit ang Hosting emulator: desktop, `/m/`, `/hours/`. Sa live titingnan ang cache header dahil hindi ito ipinapakita ng emulator.
2. Humingi ng OK, saka i-publish ang parehong version na live ngayon. Tingnan sa totoong Edge o Chrome ang login at ang pag-install ng dalawang phone app.
3. Isang linggong sabay na bukas ang dalawang link. Bawat update ay ilalagay sa pareho.
4. Bawat device: i-sync ang lahat ng unsent sa lumang link, buksan ang bago, mag-login, i-install ulit ang app, burahin ang luma. Paunti-unti, hindi sabay-sabay, dahil magda-download ulit ng data ang bawat device.
5. Kapag nakalipat na ang lahat, humingi ng hiwalay na OK bago isara ang lumang link. Bubukas pa rin sa phone ang lumang naka-install na app kahit sarado na ang site, kaya kailangang tiyaking nabura ito.

## Kung may problema
Gamitin ulit ang lumang link; iisa ang database. May rollback din sa Firebase console.

## Mga desisyon ko na puwedeng baguhin
- Manual ang publish, dahil kailangan ng OK bago ang bawat live.
- Isang linggo ang sabay na bukas na mga link.

## Hindi kasama
Automatic na publish mula GitHub, custom domain, at paggawang private ng repo (kung gagawin, pagkatapos na lang isara ang lumang link).
