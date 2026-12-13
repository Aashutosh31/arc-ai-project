import React, { useEffect, useState } from 'react';
import Icon from './ui/Icon';
import { Link, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { LINKS, isAppRoute } from '../constants/seoLinks';


const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/architecture', label: 'Architecture' },
  { to: '/features/rag-memory', label: 'Memory' },
  { to: '/features/web-research', label: 'Research' },
  { to: '/features/automation', label: 'Automation' },
  { to: '/about', label: 'About' },
];

const Page = styled.div`
  min-height: 100dvh;
  background: var(--background);
  color: var(--foreground);
  overflow-wrap: anywhere;
`;

const HeaderWrap = styled.div`
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
`;

const Nav = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  min-height: 64px;
  max-width: 1200px;
  padding: var(--space-2) clamp(12px, 3vw, 32px);
  margin: 0 auto;
`;

const Logo = styled(Link)`
  color: var(--foreground);
  font-size: 1.125rem;
  font-weight: 750;
  letter-spacing: -0.035em;
  white-space: nowrap;
`;

const NavLinks = styled.nav`
  display: flex;
  align-items: center;
  gap: 2px;
  @media (max-width: 960px) { display: none; }
`;

const NavItem = styled(Link)`
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  color: var(--foreground-muted);
  font-size: var(--text-label);
  font-weight: 550;
  &[aria-current='page'] { color: var(--selection-text); background: var(--selection); }
  &:hover { color: var(--foreground); background: var(--hover); }
`;

const NavActions = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-2);
`;

const DesktopOnlyActions = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  @media (max-width: 960px) { display: none; }
`;

const GhostLink = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 40px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  color: var(--foreground);
  font-size: var(--text-label);
  font-weight: 600;
  &:hover { background: var(--hover); }
`;

const SolidLink = styled(GhostLink)`
  background: var(--primary);
  border-color: var(--primary);
  color: var(--primary-foreground);
  &:hover { background: var(--primary); filter: brightness(1.1); }
`;

const MenuButton = styled.button`
  display: none;
  place-items: center;
  width: 40px;
  height: 40px;
  color: var(--foreground);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  cursor: pointer;
  &:hover { background: var(--hover); }
  @media (max-width: 960px) { display: grid; }
`;

const MobileMenu = styled.nav`
  display: none;
  border-top: 1px solid var(--border);
  padding: var(--space-3);
  max-height: calc(100dvh - 64px);
  overflow-y: auto;
  @media (max-width: 960px) {
    display: ${({ $open }) => ($open ? 'grid' : 'none')};
    gap: 4px;
  }
`;

const MobileMenuActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
`;

const SectionEl = styled.section`
  max-width: 1000px;
  margin: 0 auto;
  padding: clamp(24px, 4vw, 48px) clamp(16px, 4vw, 32px);
`;

const HeroWrap = styled(SectionEl)`
  padding-top: clamp(40px, 8vw, 96px);
  padding-bottom: clamp(24px, 4vw, 48px);
`;

export const Section = SectionEl;

export const SectionTag = styled.p`
  margin: 0 0 var(--space-2);
  color: var(--accent-soft);
  font-size: var(--text-small);
  font-weight: 650;
`;

const HeroTitle = styled.h1`
  max-width: 21ch;
  margin: 0 0 var(--space-4);
  font-size: var(--text-display);
  font-weight: 720;
  line-height: 1.1;
  letter-spacing: -0.045em;
`;

const HeroLead = styled.p`
  max-width: 66ch;
  color: var(--foreground-muted);
  font-size: 1.0625rem;
  line-height: 1.65;
`;

const StatRow = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: var(--space-4) var(--space-6);
  margin: var(--space-8) 0 0;
  padding-top: var(--space-4);
  border-top: 1px solid var(--border);
`;

const StatValue = styled.dt`
  color: var(--foreground);
  font-weight: 650;
`;

const StatLabel = styled.dd`
  margin: 4px 0 0;
  font-size: var(--text-small);
  line-height: 1.55;
  color: var(--foreground-muted);
`;

export const SectionHeading = styled.h2`
  margin: 0 0 var(--space-3);
  font-size: var(--text-title);
  font-weight: 690;
  letter-spacing: -0.02em;
  color: var(--foreground);
`;

export const SectionText = styled.p`
  max-width: 72ch;
  margin: 0 0 var(--space-4);
  font-size: var(--text-body);
  color: var(--foreground-muted);
  line-height: 1.7;
`;

export const BulletList = styled.ul`
  max-width: 72ch;
  list-style: disc;
  padding-inline-start: 1.25em;
  color: var(--foreground-muted);
  font-size: var(--text-body);
  line-height: 1.65;
  li + li { margin-top: var(--space-2); }
  li::marker { color: var(--primary); }
`;

export const CardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(270px, 100%), 1fr));
  gap: var(--space-4);
`;

export const Card = styled.div`
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--space-6);
`;

export const CardTitle = styled.h3`
  margin: 0 0 var(--space-2);
  font-size: 1rem;
  font-weight: 650;
  color: var(--foreground);
`;

export const CardText = styled.p`
  color: var(--foreground-muted);
  font-size: var(--text-body);
  line-height: 1.6;
`;

export const TechRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
`;

export const TechChip = styled.span`
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--foreground-muted);
  padding: 5px var(--space-2);
  font-size: var(--text-small);
`;

export const Divider = styled.hr`
  max-width: 936px;
  margin: 0 auto;
  border: 0;
  border-top: 1px solid var(--border);
`;

const CtaWrap = styled(SectionEl)`
  border-top: 1px solid var(--border);
`;

const CtaButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
`;

const FooterEl = styled.footer`
  border-top: 1px solid var(--border);
  background: var(--surface);
`;

const FooterInner = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) repeat(2, minmax(0, 1fr));
  max-width: 1000px;
  gap: var(--space-6);
  padding: var(--space-8) clamp(16px, 4vw, 32px);
  margin: 0 auto;
  @media (max-width: 520px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
`;

const FooterBrand = styled.div`
  h3 { margin: 0 0 var(--space-2); font-weight: 750; }
  p { color: var(--foreground-muted); font-size: var(--text-small); }
  @media (max-width: 520px) { grid-column: 1 / -1; }
`;

const FooterCol = styled.div`
  display: grid;
  align-content: start;
  gap: var(--space-2);
  h4 { font-weight: 650; font-size: var(--text-label); }
  a { display: flex; gap: 6px; align-items: center; color: var(--foreground-muted); font-size: var(--text-small); }
  a:hover { text-decoration: underline; color: var(--foreground); }
  svg { flex: none; width: 14px; height: 14px; }
`;

const FooterBottom = styled.div`
  max-width: 1000px;
  margin: 0 auto;
  padding: var(--space-4) clamp(16px, 4vw, 32px);
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  border-top: 1px solid var(--border);
  color: var(--foreground-muted);
  font-size: var(--text-small);
  a { text-decoration: underline; }
`;

const IconBase = (props) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props} />
);

export const GithubIcon = (p) => (
  <IconBase {...p}>
    <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.4c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.9 5.4 3.2 5.4 3.2a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.6c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.1-.5 2V21" />
  </IconBase>
);

export const LinkedinIcon = (p) => (
  <IconBase {...p}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <line x1="7.5" y1="10" x2="7.5" y2="17" />
    <circle cx="7.5" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
    <path d="M11.5 17v-4.2c0-1.6 1-2.6 2.4-2.6s2.2 1 2.2 2.6V17" />
  </IconBase>
);

export const XIcon = (p) => (
  <IconBase {...p}>
    <path d="M4 4l16 16M20 4 4 20" />
  </IconBase>
);

export const YoutubeIcon = (p) => (
  <IconBase {...p}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
    <path d="M10.5 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none" />
  </IconBase>
);

export const ArrowIcon = (p) => (
  <IconBase width="14" height="14" {...p}>
    <path d="M7 17 17 7M9 7h8v8" />
  </IconBase>
);

const useDocumentHead = (title, description) => {
  useEffect(() => {
    if (title) document.title = title;
    if (description) {
      let tag = document.querySelector('meta[name="description"]');
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('name', 'description');
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', description);
    }
  }, [title, description]);
};

/* ----------------------------------------------------------------------- */
/* Layout                                                                   */
/* ----------------------------------------------------------------------- */

const PublicAction = ({ href, primary = false, children }) => {
  const Action = primary ? SolidLink : GhostLink;
  return isAppRoute(href)
    ? <Action as={Link} to={href}>{children}</Action>
    : <Action href={href} target="_blank" rel="noopener noreferrer">{children}</Action>;
};

const SeoPageLayout = ({
  title,
  description,
  eyebrow,
  heroTitle,
  heroLead,
  stats,
  ctaTitle,
  ctaText,
  ctaPrimaryLabel = 'Try ARC-AI live',
  ctaPrimaryHref = LINKS.live,
  ctaSecondaryLabel = 'View source on GitHub',
  ctaSecondaryHref = LINKS.repo,
  children,
}) => {
  useDocumentHead(title, description);
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu whenever the route changes, so it never stays
  // open and overlapping content after a navigation.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <Page>
      <HeaderWrap>
        <Nav>
          <Logo to="/features">ARC-AI</Logo>
          <NavLinks aria-label="Product">
            {NAV_LINKS.map(({ to, label }) => (
              <NavItem key={to} to={to} aria-current={location.pathname === to ? 'page' : undefined}>{label}</NavItem>
            ))}
          </NavLinks>

          <NavActions>
            <DesktopOnlyActions><PublicAction href={LINKS.live}>Dashboard</PublicAction></DesktopOnlyActions>
            <PublicAction href={LINKS.signup} primary>Register</PublicAction>
            <MenuButton type="button" onClick={() => setMenuOpen(open => !open)} aria-label="Toggle navigation" aria-controls="public-mobile-nav" aria-expanded={menuOpen}>
              <Icon name={menuOpen ? 'close' : 'menu'} />
            </MenuButton>
          </NavActions>
        </Nav>

        <MobileMenu id="public-mobile-nav" aria-label="Product" $open={menuOpen}>
          {NAV_LINKS.map(({ to, label }) => (
            <NavItem key={to} to={to} aria-current={location.pathname === to ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}>{label}</NavItem>
          ))}
          <MobileMenuActions>
            <PublicAction href={LINKS.live}>Dashboard</PublicAction>
            <PublicAction href={LINKS.repo}><GithubIcon /> GitHub</PublicAction>
          </MobileMenuActions>
        </MobileMenu>
      </HeaderWrap>

      <HeroWrap>
        {eyebrow && <SectionTag>{eyebrow}</SectionTag>}
        <HeroTitle>{heroTitle}</HeroTitle>
        <HeroLead>{heroLead}</HeroLead>
        {Array.isArray(stats) && stats.length > 0 && (
          <StatRow>
            {stats.map((stat) => (
              <div key={stat.value}>
                <StatValue>{stat.value}</StatValue>
                <StatLabel>{stat.label}</StatLabel>
              </div>
            ))}
          </StatRow>
        )}
      </HeroWrap>

      {children}

      {(ctaTitle || ctaText) && (
        <CtaWrap>
          {ctaTitle && <SectionHeading>{ctaTitle}</SectionHeading>}
          {ctaText && <SectionText>{ctaText}</SectionText>}
          <CtaButtons>
            <PublicAction href={ctaPrimaryHref} primary>{ctaPrimaryLabel} <ArrowIcon /></PublicAction>
            <PublicAction href={ctaSecondaryHref}>{ctaSecondaryLabel}</PublicAction>
          </CtaButtons>
        </CtaWrap>
      )}

      <FooterEl>
        <FooterInner>
          <FooterBrand>
            <h3>ARC-AI</h3>
            <p>
              An autonomous, real-time conversational agent with RAG memory, live web research,
              proactive automation, and multi-workspace execution — built on the MERN stack.
            </p>
          </FooterBrand>

          <FooterCol>
            <h4>Product</h4>
            {NAV_LINKS.map((item) => (
              <Link key={item.to} to={item.to}>{item.label}</Link>
            ))}
          </FooterCol>

          <FooterCol>
            <h4>Connect</h4>
            <a href={LINKS.repo} target="_blank" rel="noopener noreferrer"><GithubIcon /> Source code</a>
            <a href={LINKS.github} target="_blank" rel="noopener noreferrer"><GithubIcon /> @Aashutosh31</a>
            <a href={LINKS.linkedin} target="_blank" rel="noopener noreferrer"><LinkedinIcon /> LinkedIn</a>
            <a href={LINKS.x} target="_blank" rel="noopener noreferrer"><XIcon /> @Aashutosh_dev31</a>
            <a href={LINKS.youtube} target="_blank" rel="noopener noreferrer"><YoutubeIcon /> Full demo</a>
          </FooterCol>
        </FooterInner>

        <FooterBottom>
          <span>© {new Date().getFullYear()} ARC-AI · Built by Aashutosh Bairagi</span>
          <a href={LINKS.repo} target="_blank" rel="noopener noreferrer">MIT Licensed — attribution required</a>
        </FooterBottom>
      </FooterEl>
    </Page>
  );
};

export default SeoPageLayout;
