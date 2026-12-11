import { createBrowserRouter } from 'react-router';
import { AppShell } from './AppShell';
import { RouteError } from './RouteError';
import { Home } from '../routes/Home';
import { NotFound } from '../routes/NotFound';
import { SettingsPage } from '../routes/SettingsPage';
import { TeacherHome } from '../routes/teacher/TeacherHome';
import { UploadChapter } from '../routes/teacher/UploadChapter';
import { StartSession } from '../routes/teacher/StartSession';
import { TeacherSession } from '../routes/teacher/TeacherSession';
import { StudentHome } from '../routes/student/StudentHome';
import { ChapterView } from '../routes/student/ChapterView';
import { LiveCaptions } from '../routes/student/LiveCaptions';
import { QuizPage } from '../routes/student/QuizPage';
import { DiagramPage } from '../routes/student/DiagramPage';

export const routes = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Home /> },
          { path: 'teacher', element: <TeacherHome /> },
          { path: 'teacher/upload', element: <UploadChapter /> },
          { path: 'teacher/session', element: <StartSession /> },
          { path: 'teacher/session/:sessionId', element: <TeacherSession /> },
          { path: 'student', element: <StudentHome /> },
          { path: 'student/chapter/:chapterId', element: <ChapterView /> },
          { path: 'student/chapter/:chapterId/quiz', element: <QuizPage /> },
          { path: 'student/chapter/:chapterId/diagram/:diagramId', element: <DiagramPage /> },
          { path: 'student/live/:sessionId', element: <LiveCaptions /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
