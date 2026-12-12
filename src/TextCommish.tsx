/**
 * Ray: "when they sign up, ask them to text 425-471-4580 and let them know they are waiting to be
 * let in." He lets each player in by hand, and a text is the surest way he hears about it: the phone
 * alert from the site has been turned away by the free server before.
 *
 * The number is a link, so a tap on a phone opens a text to it.
 */

export const COMMISH_PHONE = '425-471-4580';
const SMS = 'sms:+14254714580';

export function TextTheCommish() {
  return (
    <>
      Text the commissioner at <a href={SMS} className="textcommish">{COMMISH_PHONE}</a> with your name and team
      name, so you can be let in.
    </>
  );
}
