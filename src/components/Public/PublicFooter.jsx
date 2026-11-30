import React from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandLogo from '../UI/BrandLogo';
import { customerFeaturesEnabled } from '../../lib/runtimeConfig';
import NavigationLink from './NavigationLink';

export default function PublicFooter() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const returnTo = location.pathname === '/book' || location.state?.returnTo === '/book' ? '/book' : '/customer/account';
  const landing = ['/', '/for-shops'].includes(location.pathname);
  const locale = i18n.dir() === 'rtl' ? 'ar' : 'en';
  const brand = <div className="public-footer-brand">
    <div className="public-footer-identity">
      <NavigationLink to="/" aria-label={t('common.brandHome')}><BrandLogo decorative size="footer" symbolOnSmallScreens={landing} /></NavigationLink>
      <p>{t(landing ? 'landingRefresh.footer' : 'publicNav.footerMessage')}</p>
    </div>
    <div className="public-store-badges">
      <a href="https://apps.apple.com/kw/app/barber/id6833851524">
        <img src={`/store-badges/app-store-${locale}.svg`} alt={t('publicNav.downloadAppStore')} width="120" height="40" />
      </a>
      <a href={`https://play.google.com/store/apps/details?id=com.barberplusplus.customer&gl=KW&hl=${locale}`}>
        <img className="public-google-play-badge" src={`/store-badges/google-play-${locale}.png`} alt={t('publicNav.downloadGooglePlay')} width="155" height="60" />
      </a>
    </div>
  </div>;
  if (landing) return <footer className="public-footer lp-footer">
    <div className="public-footer-inner">
      {brand}
      <nav aria-label={t('publicNav.help')}><NavigationLink to="/privacy">{t('landing.footer.privacy')}</NavigationLink><a href="mailto:support@barberplusplus.com">{t('landingRefresh.support')}</a></nav>
    </div>
  </footer>;
  return <footer className="public-footer">
    <div className="public-footer-inner">
      {brand}
      {customerFeaturesEnabled && <nav aria-label={t('publicNav.forCustomers')}><h2>{t('publicNav.forCustomers')}</h2><NavigationLink to="/book">{t('publicNav.book')}</NavigationLink><NavigationLink to="/customer/account">{t('publicNav.myAccount')}</NavigationLink><NavigationLink to="/customer/sign-in" state={{ returnTo }}>{t('publicNav.customerSignIn')}</NavigationLink></nav>}
      <nav aria-label={t('publicNav.forShops')}><h2>{t('publicNav.forShops')}</h2><NavigationLink to="/for-shops">{t('publicNav.shopFeatures')}</NavigationLink><NavigationLink to="/login">{t('publicNav.teamSignIn')}</NavigationLink></nav>
      <nav aria-label={t('publicNav.help')}><h2>{t('publicNav.help')}</h2><NavigationLink to="/privacy">{t('landing.footer.privacy')}</NavigationLink><a href="mailto:support@barberplusplus.com">{t('landing.footer.contact')}</a></nav>
    </div>
    <p className="public-copyright">© {new Date().getFullYear()} {t('landing.footer.copyright')}</p>
  </footer>;
}
