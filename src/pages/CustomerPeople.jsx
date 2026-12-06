import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil, Trash2, UserPlus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { usePublicNavigationBusy } from '../components/Public/PublicNavigationContext';
import { customerAuthService } from '../services/customerAuth.service';
import './CustomerBooking.css';
import './CustomerAuth.css';
import './CustomerAccount.css';
import './CustomerFavourites.css';
import './CustomerPeople.css';

export const PERSON_NAME_MAX = 40;
const KNOWN_ERRORS = ['PEOPLE_LIMIT', 'PERSON_EXISTS', 'PERSON_NOT_FOUND', 'INVALID_PERSON_NAME'];

// Saved people are names only. They help the shop see who each appointment in
// a group booking is for; they hold no contact details or account access.
export default function CustomerPeople() {
  const { customer, loading: authLoading } = useCustomerAuth();
  const { t, i18n } = useTranslation(); const tr = (key, options) => t(`customerPeople.${key}`, options);
  const arabic = i18n.language.startsWith('ar');
  const owner = customer?.id || '';
  const account = useRef(owner); account.current = owner;
  const [state, setState] = useState({ people: [], limit: 0, loading: true });
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  usePublicNavigationBusy(Boolean(busy));
  useEffect(() => { document.title = `${tr('title')} | Barber++`; }, [t]);
  useEffect(() => {
    if (!owner) return undefined;
    let active = true;
    setState({ people: [], limit: 0, loading: true }); setEditing(null); setRemoving(''); setError(''); setStatus('');
    customerAuthService.savedPeople()
      .then(result => { if (active) setState({ people: result.people || [], limit: result.limit || 0, loading: false }); })
      .catch(failure => { if (active) { setState(current => ({ ...current, loading: false })); setError(failure.message || 'UNAVAILABLE'); } });
    return () => { active = false; };
  }, [owner]);
  const message = code => tr(`errors.${KNOWN_ERRORS.includes(code) ? code : 'UNAVAILABLE'}`, { limit: state.limit });
  const run = async (key, action, done) => {
    if (busy) return;
    const started = owner; setBusy(key); setError(''); setStatus('');
    try {
      const result = await action();
      if (started !== account.current) return;
      setState({ people: result.people || [], limit: result.limit || 0, loading: false }); done();
    } catch (failure) {
      if (started !== account.current) return;
      setError(failure.message || 'UNAVAILABLE');
      if (failure.message === 'PERSON_NOT_FOUND') {
        setEditing(null);
        const result = await customerAuthService.savedPeople().catch(() => null);
        if (result && started === account.current) setState({ people: result.people || [], limit: result.limit || 0, loading: false });
      }
    }
    finally { if (started === account.current) setBusy(''); }
  };
  const add = event => {
    event.preventDefault();
    const value = name.trim(); if (!value) { setError('INVALID_PERSON_NAME'); return; }
    run('add', () => customerAuthService.savePerson(value), () => { setName(''); setStatus(tr('added', { name: value })); });
  };
  const rename = event => {
    event.preventDefault();
    const value = editing.name.trim(); if (!value) { setError('INVALID_PERSON_NAME'); return; }
    run(editing.id, () => customerAuthService.savePerson(value, editing.id), () => { setEditing(null); setStatus(tr('renamed', { name: value })); });
  };
  const remove = person => run(person.id, () => customerAuthService.removePerson(person.id), () => { setRemoving(''); setStatus(tr('removed', { name: person.name })); });
  if (!authLoading && !customer) return <Navigate to="/customer/sign-in" replace />;
  const full = state.limit > 0 && state.people.length >= state.limit;
  return <div className="customer-booking ca-page" dir={arabic ? 'rtl' : 'ltr'}><main className="ca-main ca-account cf-page cp-page">
    <Link className="cb-text-button ca-back" to="/customer/account"><ArrowLeft size={18} aria-hidden="true" />{t('customerFavourites.backAccount')}</Link>
    <header className="ca-account-heading"><div><p className="ca-eyebrow">{t('customerAuth.customerAccount')}</p><h1>{tr('title')}</h1><p className="cp-intro">{tr('intro')}</p></div></header>
    {error && <p className="cb-alert" role="alert">{message(error)}</p>}
    <p className="cf-feedback" role="status">{status}</p>
    {authLoading || state.loading ? <p className="ca-loading" role="status"><Loader2 className="cb-spinner" size={22} aria-hidden="true" />{t('customerAuth.loading')}</p> : <>
      <form className="cp-add" onSubmit={add} noValidate>
        <label htmlFor="cp-new-name">{tr('addLabel')}</label>
        <div className="cp-add-row">
          <input id="cp-new-name" value={name} maxLength={PERSON_NAME_MAX} autoComplete="off" placeholder={tr('placeholder')} disabled={full || Boolean(busy)} onChange={event => setName(event.target.value)} aria-describedby="cp-count" />
          <button type="submit" className="cb-primary" disabled={full || Boolean(busy)}>{busy === 'add' ? <Loader2 className="cb-spinner" size={17} aria-hidden="true" /> : <UserPlus size={17} aria-hidden="true" />}{tr('add')}</button>
        </div>
        <p id="cp-count" className="cp-count">{full ? tr('full', { limit: state.limit }) : tr('count', { count: state.people.length, limit: state.limit })}</p>
      </form>
      <section className="cf-group" aria-labelledby="cp-list-title"><header><h2 id="cp-list-title">{tr('listTitle')}</h2><span>{state.people.length}</span></header>
        {!state.people.length ? <section className="cf-empty"><Users size={34} aria-hidden="true" /><h2>{tr('emptyTitle')}</h2><p>{tr('emptyText')}</p></section> : <ul className="cp-list">
          {state.people.map(person => <li key={person.id} className="cp-item">
            {editing?.id === person.id ? <form className="cp-edit" onSubmit={rename} noValidate>
              <label className="sr-only" htmlFor={`cp-edit-${person.id}`}>{tr('renameLabel', { name: person.name })}</label>
              <input id={`cp-edit-${person.id}`} value={editing.name} maxLength={PERSON_NAME_MAX} autoComplete="off" autoFocus disabled={Boolean(busy)} onChange={event => setEditing({ ...editing, name: event.target.value })} />
              <div className="cp-actions"><button type="submit" className="cb-primary" disabled={Boolean(busy)}>{busy === person.id && <Loader2 className="cb-spinner" size={17} aria-hidden="true" />}{tr('save')}</button><button type="button" className="cb-secondary" disabled={Boolean(busy)} onClick={() => setEditing(null)}>{t('customerAuth.cancel')}</button></div>
            </form> : removing === person.id ? <div className="cp-confirm">
              <p>{tr('removeConfirm', { name: person.name })}</p>
              <div className="cp-actions"><button type="button" className="cb-primary cp-danger" disabled={Boolean(busy)} onClick={() => remove(person)}>{busy === person.id && <Loader2 className="cb-spinner" size={17} aria-hidden="true" />}{tr('remove')}</button><button type="button" className="cb-secondary" disabled={Boolean(busy)} onClick={() => setRemoving('')}>{t('customerAuth.cancel')}</button></div>
            </div> : <>
              <span className="cp-name" dir="auto">{person.name}</span>
              <div className="cp-actions">
                <button type="button" className="cb-text-button" disabled={Boolean(busy)} onClick={() => { setRemoving(''); setEditing({ id: person.id, name: person.name }); }} aria-label={tr('renameLabel', { name: person.name })}><Pencil size={16} aria-hidden="true" />{tr('rename')}</button>
                <button type="button" className="cb-text-button" disabled={Boolean(busy)} onClick={() => { setEditing(null); setRemoving(person.id); }} aria-label={tr('removeLabel', { name: person.name })}><Trash2 size={16} aria-hidden="true" />{tr('remove')}</button>
              </div>
            </>}
          </li>)}
        </ul>}
      </section>
      <p className="cp-note">{tr('historyNote')}</p>
    </>}
  </main></div>;
}
