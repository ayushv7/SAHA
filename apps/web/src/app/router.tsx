import { createBrowserRouter, Navigate, useLocation, useParams } from 'react-router';
import { AppShell } from './AppShell';
import { RouteError } from './RouteError';
import { Home } from '../routes/Home';
import { About } from '../routes/About';
import { NotFound } from '../routes/NotFound';
import { ProfilePage } from '../routes/ProfilePage';
import { ProgressPage } from '../routes/ProgressPage';
import { JoinClass } from '../routes/classroom/JoinClass';
import { PathwaysPage } from '../routes/pathways/PathwaysPage';
import { PathwayHub } from '../routes/pathways/PathwayHub';
import { TeacherHome } from '../routes/teacher/TeacherHome';
import { UploadChapter } from '../routes/teacher/UploadChapter';
import { StartSession } from '../routes/teacher/StartSession';
import { TeacherSession } from '../routes/teacher/TeacherSession';
import { StudentHome } from '../routes/student/StudentHome';
import { ChapterView } from '../routes/student/ChapterView';
import { LiveCaptions } from '../routes/student/LiveCaptions';
import { QuizPage } from '../routes/student/QuizPage';
import { DiagramPage } from '../routes/student/DiagramPage';

/** Old addresses (P1–P6) still work: they redirect to the student-first routes. */
function Moved({ to }: { to: (params: Record<string, string | undefined>) => string }) {
  const { search, hash } = useLocation();
  return <Navigate replace to={`${to(useParams())}${search}${hash}`} />;
}

export const routes = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Home /> },
          { path: 'about', element: <About /> },
          { path: 'classroom', element: <JoinClass /> },
          { path: 'classroom/:sessionId', element: <LiveCaptions /> },
          { path: 'learn', element: <StudentHome /> },
          { path: 'learn/:chapterId', element: <ChapterView /> },
          { path: 'learn/:chapterId/quiz', element: <QuizPage /> },
          { path: 'learn/:chapterId/diagram/:diagramId', element: <DiagramPage /> },
          { path: 'pathways', element: <PathwaysPage /> },
          { path: 'pathways/:pathwayId', element: <PathwayHub /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'progress', element: <ProgressPage /> },
          { path: 'teacher', element: <TeacherHome /> },
          { path: 'teacher/upload', element: <UploadChapter /> },
          { path: 'teacher/session', element: <StartSession /> },
          { path: 'teacher/session/:sessionId', element: <TeacherSession /> },
          { path: 'settings', element: <Navigate replace to="/profile" /> },
          { path: 'student', element: <Navigate replace to="/learn" /> },
          {
            path: 'student/chapter/:chapterId',
            element: <Moved to={(p) => `/learn/${p.chapterId ?? ''}`} />,
          },
          {
            path: 'student/chapter/:chapterId/quiz',
            element: <Moved to={(p) => `/learn/${p.chapterId ?? ''}/quiz`} />,
          },
          {
            path: 'student/chapter/:chapterId/diagram/:diagramId',
            element: (
              <Moved to={(p) => `/learn/${p.chapterId ?? ''}/diagram/${p.diagramId ?? ''}`} />
            ),
          },
          {
            path: 'student/live/:sessionId',
            element: <Moved to={(p) => `/classroom/${p.sessionId ?? ''}`} />,
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
