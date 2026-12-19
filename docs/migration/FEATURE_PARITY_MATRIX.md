# Feature Parity Matrix — Legacy Vue/Python vs. React/GraphQL/MySQL

| Route | Module | Roles | Legacy Implementation | Migrated Implementation | Status |
|---|---|---|---|---|---|
| `/login` | Authentication | Public | Vue + REST `/api/auth/login` | React `LoginPage` + GraphQL `login` | Parity |
| `/dashboard` | Role Dashboard | All | Vue + REST `/api/dashboard` | React `DashboardPage` + GraphQL `dashboardSummary` | Parity |
| `/profile` | My Profile | All | Vue + REST `/api/profiles/me` | React `ProfilePage` + GraphQL `myProfile` | Parity |
| `/profile/edit` | Edit Profile | All | Vue + REST `PUT /api/profiles/me` | React `ProfileEditPage` + GraphQL `updateMyProfile` | Parity |
| `/users` | User Management | HOD | Vue table + REST `/api/users` | React `UsersPage` + TanStack `DataGrid` + GraphQL `users` | Upgraded |
| `/users/new`, `/users/:id/edit` | User CRUD | HOD | Vue form + REST | React `UserFormPage` + GraphQL `createUser`/`updateUser` | Parity |
| `/approvals` | Profile Approvals | HOD | Vue table + REST | React `ProfileApprovalsPage` + TanStack `DataGrid` | Upgraded |
| `/courses` | Course Catalog | All | Vue table + REST `/api/courses` | React `CoursesPage` + TanStack `DataGrid` | Upgraded |
| `/courses/new`, `/courses/:id/edit` | Course CRUD | HOD, Professor | Vue form + REST | React `CourseFormPage` + GraphQL | Parity |
| `/courses/:id` | Course Detail & Activities | All | Vue detail + REST | React `CourseDetailPage` + GraphQL | Parity |
| `/library` | Digital Library | All | Vue list + REST `/api/library` | React `LibraryPage` + TanStack `DataGrid` + inline single-tab PDF viewer | Upgraded |
| `/library/upload`, `/library/:id/edit` | Library Upload/Edit | HOD, Professor | Vue form + multipart REST | React `LibraryFormPage` + authenticated REST upload + GraphQL edit | Parity |
| `/fees` | Fees & Receipts | HOD, Student | Vue tables + REST `/api/fees` | React `FeesPage` + dual TanStack `DataGrid`s | Upgraded |
| `/fees/new`, `/fees/:id/edit` | Fee CRUD | HOD | Vue form + REST | React `FeeFormPage` + GraphQL (`DECIMAL(12,2)`) | Upgraded |
| `/fees/:id/pay` | Simulated Payment | Student | Vue demo pay + REST | React `DemoPaymentPage` + atomic GraphQL `processDemoPayment` | Upgraded |
| `/exams` | Examinations | All | Vue table + REST `/api/exams` | React `ExamsPage` + TanStack `DataGrid` | Upgraded |
| `/exams/new`, `/exams/:id/edit` | Exam Builder | HOD, Professor | Vue form + REST | React `ExamFormPage` + GraphQL | Parity |
| `/exams/:id/attempt` | Exam Runner | Student | Vue runner + REST | React `ExamAttemptPage` + GraphQL | Parity |
| `/exams/:id/evaluate` | Exam Evaluation | HOD, Professor | Vue grader + REST | React `ExamEvaluatePage` + GraphQL | Parity |

## Removed Legacy Mock / Unused Artifacts

- Removed unused Vue mock pages (`CampusFacilitiesPage.vue`, `CourseRegistrationPage.vue`, `ExaminationHelpPage.vue`, `FeeInformationPage.vue`, `LibraryServicesPage.vue`, `StudentProfilePage.vue`) and `src/data/mockPortalData.js` / `src/services/demoSession.js`.
- Preserved `campusdesk-demo/backend/` as read-only legacy source for SQLite-to-MySQL migration testing and rollback reference.
