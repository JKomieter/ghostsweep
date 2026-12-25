/**
 * Adult and dating sites (from Maigret's own site tags, plus a few it doesn't tag).
 *
 * An Identity Shadow match only means "someone uses this username there". On these sites a wrong guess
 * can really upset someone, so matches are hidden until the user asks to see them.
 *
 * Keep in step with src/sensitive-sites.ts in ghostsweep-orchestration.
 */
export const SENSITIVE_DOMAINS: ReadonlySet<string> = new Set(
  `24open.ru actual-porn.org adultfriendfinder.com allthingsworn.com amateur.tv apclips.com ashleymadison.com
  badoo.com bongacams.com cam4.com chaturbate.com chaturbator.su chpoking.ru damochka.ru dateamillionaire.com
  dating.rambler.ru dating.ru empflix.com eporner.com erome.com fetlife.com foropl.com forum.oneclickchicks.com
  forumophilia.com fotostrana.ru gays.com grindr.com hc-bb-international.com heavy-r.com imagefap.com kandaulismus.cz
  letschatlove.com liebe69.de livejasmin.com love.mail.ru loveplanet.ru lushstories.com manyvids.com smutty.com
  massagerepublic.com meendo.net motherless.com mydarling.ru myfreecams.com nekto.me nelubit.ru onanistov.net
  onanizm.club onlyfans.com onlyfinder.com okcupid.com plentyoffish.com pocketstars.com pof.com porevo.site
  pornhub.com pornsavant.com redtube.com redtube.com.br rockettube.com romanticcollection.ru royalcams.com
  russpuss.ru sbongacams.com sexopedia.ru skorozamuj.com spankbang.com stripchat.com stripchat.global
  syberpussy.com tagged.com tinder.com tnaflix.com xhamster.com xnxx.com xvideos.com youporn.com`.split(/\s+/)
);

/** True for a profile on an adult or dating site, by address (subdomains included). */
export function isSensitiveProfile(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  const labels = host.split(".");
  return labels.some((_, i) => SENSITIVE_DOMAINS.has(labels.slice(i).join(".")));
}
