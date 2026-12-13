const { detectPublicGithubProfileIntent } = require('./publicGithubProfileIntent');
const { detectPublicReleaseIntent } = require('./publicReleaseIntent');
const OWNER=/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
const REPO=/^[a-zA-Z0-9_.-]{1,100}$/;
function correctPublicGithubToolArgs(args, userText) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || args.provider !== 'github-public')
    return { ok:false, corrected:false, error:'The GitHub lookup arguments were invalid. Please ask again with a public username or owner/repository.' };
  const profile=detectPublicGithubProfileIntent(userText);
  const release=detectPublicReleaseIntent(userText);
  const owner=typeof args.owner==='string'&&OWNER.test(args.owner)?args.owner:(profile?.owner||release?.owner||null);
  const resource = ['profile', 'release'].includes(args.resource) ? args.resource : release ? 'release' : profile ? 'profile' : null;
  if(resource==='profile'&&owner&&(!args.repo||args.repo===null))
    return {ok:true,corrected:args.resource!=='profile'||args.repo===null,args:{query:String(args.query||userText||'').slice(0,1000),provider:'github-public',resource:'profile',owner}};
  const repo=typeof args.repo==='string'&&REPO.test(args.repo)?args.repo:(release?.repo||null);
  if(resource==='release'&&owner&&repo)
    return {ok:true,corrected:args.resource!=='release'||args.repo!==repo,args:{query:String(args.query||userText||'').slice(0,1000),provider:'github-public',resource:'release',owner,repo}};
  return {ok:false,corrected:false,error:profile&&!profile.owner?'Which GitHub username should I look up?':release&&!release.repo?'Which public GitHub repository should I check?':'I could not safely identify the public GitHub profile or repository. Please provide a username or owner/repository.'};
}
module.exports={correctPublicGithubToolArgs};
