import { useEffect, useRef, useState } from 'react';
import type { Mode } from '../engine/types';
import { closeTour, useWorld } from '../store';

const STEPS: Record<Mode, { title: string; text: string }[]> = {
  incident: [
    { title: 'One case, four jobs', text: 'Sarah in Accounting keeps getting locked out. You will play Help Desk, Systems Admin, Network Admin and SOC Analyst. Switch roles at the top of the screen. Each role sees different apps.' },
    { title: 'Look first, then hand over', text: 'Any role may look around. To change something, a role needs a work order, and you create one by sending a handoff from Case File.' },
    { title: 'Pin what matters', text: 'Whenever a record explains something, choose Pin. Pinned evidence travels with your handoffs and counts in the debrief.' },
    { title: 'Time is yours', text: 'The clock only moves when you act. Use the clock menu at the bottom right to let minutes pass, for example to see whether a fix holds.' },
    { title: 'Start here', text: 'Open the ticket, confirm who is calling, then talk to Sarah in Chat. Hints are in Case File if you get stuck.' },
  ],
  career: [
    { title: 'Your first job in IT', text: 'You start as an intern and work five shifts: help desk, systems, network, security, and one on call.' },
    { title: 'Real fixes only', text: 'Tickets close when the simulated company is actually repaired. Use the apps to find the fault, change it, then resolve the ticket.' },
    { title: 'You are supervised', text: 'Your supervisor stops risky actions once and explains why. If you insist, it goes ahead and your reputation takes the hit.' },
    { title: 'Choices stay with you', text: 'What you skip or break comes back in later shifts. Reach 70 reputation by the end of shift four and you earn a promotion.' },
  ],
  sandbox: [
    { title: 'Your own company to break', text: 'You are the Range Operator with every console open. Nothing here affects your case or career saves.' },
    { title: 'Inject and observe', text: 'Pick a fault in the Range Console, let time pass, then follow it through the logs, the topology and the people it affects.' },
    { title: 'Snapshots', text: 'Save a snapshot before you experiment. Restoring one brings back every account, device and log exactly.' },
  ],
};

export function Tour() {
  const mode = useWorld().config.mode;
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const steps = STEPS[mode];
  const s = steps[i]!;
  return (
    <dialog ref={ref} className="modal" aria-labelledby="tour-title" onClose={closeTour}>
      <p className="step">{i + 1} of {steps.length}</p>
      <h2 id="tour-title">{s.title}</h2>
      <p>{s.text}</p>
      <div className="row end">
        {i > 0 && <button type="button" className="btn" onClick={() => setI(i - 1)}>Back</button>}
        {i < steps.length - 1 && <button type="button" className="btn quiet" onClick={closeTour}>Skip</button>}
        {i < steps.length - 1 ? <button type="button" className="btn primary" onClick={() => setI(i + 1)}>Next</button> : <button type="button" className="btn primary" onClick={closeTour}>Start</button>}
      </div>
    </dialog>
  );
}
