import { Link } from 'react-router';
import { PATHWAYS } from '../../lib/pathways';
import { useProfile } from '../../stores/settings';
import { PageHeader } from '../../components/PageHeader';

export function PathwaysPage() {
  const chosen = useProfile((s) => s.pathways);
  return (
    <>
      <PageHeader title="Pathways" eyebrow="Learn your way">
        <p className="lede">
          A pathway sets up both Classroom and Self-Learning for a way of learning. Combine as many
          as help. They are named by need; anyone can use any of them.
        </p>
      </PageHeader>
      <ul className="pathway-list">
        {PATHWAYS.map((p) => (
          <li key={p.id}>
            <h2>
              <Link to={`/pathways/${p.id}`}>{p.label}</Link>
            </h2>
            <p className="pathway-option__condition">{p.condition}</p>
            <p>{p.summary}</p>
            {chosen.includes(p.id) && <span className="badge badge--live">On for you</span>}
          </li>
        ))}
      </ul>
    </>
  );
}
