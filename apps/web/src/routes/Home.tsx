import { Link } from 'react-router';
import { PageHeader } from '../components/PageHeader';

export function Home() {
  return (
    <>
      <PageHeader title="Every student in the room can follow the lesson" eyebrow="SAHA">
        <p className="lede">
          A teacher uploads a chapter and teaches as usual. Students see live captions on their own
          devices over the school network, and the transcript is saved into the chapter afterwards.
          No internet connection is needed in the classroom.
        </p>
      </PageHeader>
      <div className="columns">
        <div>
          <section className="section" aria-labelledby="teachers-heading">
            <h2 id="teachers-heading">Teachers</h2>
            <ol>
              <li>Upload a chapter PDF and your notes.</li>
              <li>Start a class session. Students join from the link you share.</li>
              <li>End the session. The transcript is added to the chapter.</li>
            </ol>
            <Link className="button" to="/teacher">
              Open teacher view
            </Link>
          </section>
          <section className="section" aria-labelledby="students-heading">
            <h2 id="students-heading">Students</h2>
            <p>
              Join a live class to read captions as the teacher speaks, or open a chapter to read
              the text, download the files and review past class transcripts.
            </p>
            <Link className="button button--secondary" to="/student">
              Open student view
            </Link>
          </section>
        </div>
        <aside aria-labelledby="settings-aside">
          <h2 id="settings-aside">Make it easier to read</h2>
          <p>
            Text size, contrast and spacing are in <Link to="/settings">Settings</Link>. Your choice
            is saved on this device and applies to every page.
          </p>
        </aside>
      </div>
    </>
  );
}
