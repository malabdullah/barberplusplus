import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { CustomerAuthProvider, useCustomerAuth } from './CustomerAuthContext';
const getProfile = vi.hoisted(() => vi.fn());
const workOnlySession = vi.hoisted(() => vi.fn());
const listeners = vi.hoisted(() => []);
vi.mock('../lib/runtimeConfig', () => ({customerFeaturesEnabled:true}));
vi.mock('../services/customerAuth.service', () => ({customerAuthService:{getProfile,subscribe:callback=>{listeners.push(callback);return {unsubscribe:vi.fn()};}},workOnlySession}));
beforeEach(()=>{workOnlySession.mockResolvedValue(false);listeners.length=0;});
afterEach(()=>{cleanup();vi.resetAllMocks();});
function View(){
  const {customer,loading}=useCustomerAuth();
  return <><Link to="/customer/account">Personal</Link><output>{loading?'loading':JSON.stringify(customer)}</output></>;
}
it('refreshes ownership on returning from work so a newly created chair cannot be selected as a customer',async()=>{
  getProfile.mockResolvedValueOnce({id:'manager',ownBarberIds:[]});
  render(<MemoryRouter initialEntries={['/dashboard/my-chair']}><CustomerAuthProvider><View /></CustomerAuthProvider></MemoryRouter>);
  await screen.findByText('{"id":"manager","ownBarberIds":[]}');
  getProfile.mockResolvedValueOnce({id:'manager',ownBarberIds:['new-chair']});
  fireEvent.click(screen.getByRole('link',{name:'Personal'}));
  await screen.findByText('{"id":"manager","ownBarberIds":["new-chair"]}');
  expect(getProfile).toHaveBeenCalledTimes(2);
});
it('exposes a work-only staff session without a customer profile',async()=>{
  getProfile.mockResolvedValue(null); workOnlySession.mockResolvedValue(true);
  function Work(){ const {workOnly,loading}=useCustomerAuth(); return <output>{loading?'loading':String(workOnly)}</output>; }
  render(<MemoryRouter initialEntries={['/book']}><CustomerAuthProvider><Work /></CustomerAuthProvider></MemoryRouter>);
  await screen.findByText('true');
});
it('clears the work-only flag on sign-out and ignores a late answer for the previous account',async()=>{
  getProfile.mockResolvedValue(null); workOnlySession.mockResolvedValue(true);
  function Work(){ const {workOnly}=useCustomerAuth(); return <output>{String(workOnly)}</output>; }
  render(<MemoryRouter initialEntries={['/book']}><CustomerAuthProvider><Work /></CustomerAuthProvider></MemoryRouter>);
  await screen.findByText('true');
  let late; workOnlySession.mockReturnValueOnce(new Promise(resolve => { late = resolve; }));
  await act(async()=>{ listeners.forEach(listener => listener('TOKEN_REFRESHED',{user:{id:'staff'}})); await new Promise(r=>setTimeout(r,5)); });
  act(()=>listeners.forEach(listener => listener('SIGNED_OUT',null)));
  expect(screen.getByText('false')).toBeInTheDocument();
  await act(async()=>{ late(true); await Promise.resolve(); });
  expect(screen.getByText('false')).toBeInTheDocument();
});
