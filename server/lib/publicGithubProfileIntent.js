const SAFE_OWNER = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
function detectPublicGithubProfileIntent(text) {
  const value=String(text||'').trim();
  if(!/\bgithub\b/i.test(value)||!(/\b(profile|user|account)\b/i.test(value)))return null;
  let owner=null;
  const url=value.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})(?![a-zA-Z0-9-])/i);
  const handle=value.match(/@([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\b/);
  const named=value.match(/\b(?:profile|user|account)\s+(?:of|for|by)\s+([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\b/i);
  owner=(url&&url[1])||(handle&&handle[1])||(named&&named[1])||null;
  if (owner && ['the','a','an','my','me','user','profile'].includes(owner.toLowerCase())) owner=null;
  return {resource:'profile',owner:owner&&SAFE_OWNER.test(owner)?owner:null,provider:'github-public'};
}
module.exports={detectPublicGithubProfileIntent};
