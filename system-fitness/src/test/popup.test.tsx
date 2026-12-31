import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { EventPopup } from '../screens/home/EventPopup';

function openEvent(id = 'ev-static') {
  const onClose = vi.fn();
  const event = { id, title:'Arena challenges', type:'System update', body:'Choose a trial.' };
  render(<MemoryRouter><EventPopup event={event} onClose={onClose}/></MemoryRouter>);
  const popup = screen.getByRole('dialog',{ name:event.title });
  return { popup, onClose };
}

it('shows both real challenge destinations and coin rewards', () => {
  const {popup} = openEvent();
  const daily = within(popup).getByRole('link',{name:/Daily trial/});
  const weekly = within(popup).getByRole('link',{name:/Weekly trial/});
  expect(daily).toHaveAttribute('href','/arena?mode=daily');
  expect(daily).toHaveTextContent('+25 Gold');
  expect(weekly).toHaveAttribute('href','/arena?mode=weekly');
  expect(weekly).toHaveTextContent('+150 Gold');
  expect(popup).not.toHaveTextContent(/24H|S\+|\+XP|ACKNOWLEDGED/);
});

it('handles the dismiss button, native cancel and backdrop without closing on a content click', () => {
  const {popup,onClose} = openEvent();
  fireEvent.click(screen.getByText('Choose a trial.'));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(within(popup).getByRole('button',{name:'Close dialog'}));
  fireEvent(popup,new Event('cancel',{cancelable:true}));
  fireEvent.click(popup);
  expect(onClose).toHaveBeenCalledTimes(3);
});

it.each([['ev-return','/fatigue'],['ev-recal','/recalibration'],['ev-mission','/arena']])('routes %s to the relevant screen', (id,href) => {
  const {popup} = openEvent(id);
  expect(within(popup).getByRole('link')).toHaveAttribute('href',href);
});
