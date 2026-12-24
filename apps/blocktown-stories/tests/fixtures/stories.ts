import type { Draft } from '../../shared/series';

/** Two parts of one series, the way the writer sends them. */
export const RULE = 'every lie makes your nose grow';
export const ONE = `PLAN: Leo wants the last croissant without paying. Grandma Pearl stops him.
HERO: Leo
NEW: Bloop | a curious robot | asks too much | robot
#hook bakery
Leo: In this town, lying grows your nose! *
Mia: Leo! Your nose just hit me!
#problem bakery
Grandma Pearl: Who took a bite of this croissant?
Leo: Not me. I hate croissants! *
Mia: Your nose is in the cake now.
Leo: I am only smelling the cake.
Grandma Pearl: Then pay me one coin.
#escalation town
Leo: I paid the robot yesterday! *
Bloop: I am the robot. You did not.
Leo: This robot is broken! *
Mia: Stop! Your nose opened the mailbox!
Bloop: Now it is eating my phone.
#twist bakery
Mr. Shine: I will tell you who ate it.
Grandma Pearl: It was me. I never lie! *
Mia: Grandma! Your nose is growing too!
Leo: You bit your own croissant?
#cliffhanger bakery
Mia: Look! Something is behind that door.
Leo: Whose nose is that?`;
export const TWO = `PLAN: Leo wants to know whose nose came through the door.
HERO: Leo
NEW: Pip | the little cousin | says everything twice | human
#hook town
Mia: That nose came through the door!
Leo: I am not scared of a nose! *
#problem town
Pip: Your nose is shaking. It is shaking.
Leo: It is dancing. *
Grandma Pearl: Give me that key, Leo.
Leo: I do not have any key! *
Mia: The key hangs on your nose.
#escalation park
Pip: Run! The door is walking!
Leo: Doors love me. I am their king! *
Mia: Your nose is in the tree now.
Grandma Pearl: Good. Hang my hat on it.
Leo: I like this hat!
#twist town
Mr. Shine: It is my nose in there.
Mia: You said you never lie!
Mr. Shine: I lied about my hair. *
Pip: You have no hair. No hair.
#cliffhanger town
Mia: Then who is opening the door?
Leo: Why is that phone ringing inside?`;
export const NOTES_ONE: Partial<Draft> = { seriesTitle: 'Noses Never Lie', title: 'Grandma Bit My Croissant', emoji: '🥐', summary: 'Leo ate a croissant and lied about it. Grandma Pearl had bitten it first.', changes: 'Grandma Pearl has a long nose too.', cliffhanger: 'A huge nose pushes through the bakery door.', joke: 'the nose that opened the mailbox', callback: '', relationships: [{ name: 'Mr. Shine', now: 'wants to use my lies' }] };
export const NOTES_TWO: Partial<Draft> = { seriesTitle: '', title: 'The Door Has a Nose', emoji: '🚪', summary: 'The nose in the door belongs to Mr. Shine.', changes: 'Mr. Shine is caught.', cliffhanger: 'A phone rings behind the open door.', joke: 'Leo is the king of doors', callback: 'the mailbox nose', relationships: [] };
