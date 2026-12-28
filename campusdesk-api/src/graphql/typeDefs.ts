export const typeDefs = `#graphql
  enum UserRole {
    super_admin
    hod
    professor
    student
    custom
  }

  enum ProfileStatus {
    Draft
    Submitted
    Approved
    Rejected
  }

  enum ProfileType {
    student
    professor
  }

  enum CourseStatus {
    Draft
    Published
    Archived
  }

  enum FeeStatus {
    Pending
    Partial
    Paid
  }

  enum PaymentStatus {
    Success
    Failed
  }

  enum ExamQuestionType {
    mcq
    true_false
    short_answer
  }

  enum ExamAttemptStatus {
    InProgress
    Submitted
    Evaluated
  }

  type Department {
    id: Int!
    code: String!
    name: String!
  }

  type UserType {
    id: Int!
    code: String!
    name: String!
    description: String!
    baseRole: UserRole!
    isSystem: Boolean!
    isSuperAdmin: Boolean!
    isActive: Boolean!
    displayOrder: Int!
    createdAt: String!
  }

  type PermissionItem {
    id: Int!
    permissionKey: String!
    module: String!
    moduleLabel: String!
    feature: String!
    description: String!
    displayOrder: Int!
    superAdminOnly: Boolean!
  }

  type PermissionMatrixEntry {
    userTypeId: Int!
    permissionKey: String!
    isEnabled: Boolean!
  }

  type AccessControlMatrix {
    userTypes: [UserType!]!
    permissions: [PermissionItem!]!
    entries: [PermissionMatrixEntry!]!
  }

  type AuthUser {
    id: Int!
    username: String!
    email: String!
    role: UserRole!
    userTypeId: Int
    userTypeCode: String!
    userTypeName: String!
    isSuperAdmin: Boolean!
    permissions: [String!]!
    fullName: String!
    departmentId: Int
    departmentName: String
    departmentCode: String
    isActive: Boolean!
  }

  type AuthPayload {
    accessToken: String!
    tokenType: String!
    user: AuthUser!
  }

  type LogoutPayload {
    loggedOut: Boolean!
  }

  type DeletePayload {
    deleted: Boolean!
    id: Int!
  }

  type ResetPasswordPayload {
    reset: Boolean!
    userId: Int!
  }

  type NotificationItem {
    id: String!
    severity: String!
    title: String!
    detail: String!
    route: String!
  }

  type DashboardMetrics {
    totalStudents: Int
    totalProfessors: Int
    totalCourses: Int
    pendingProfileApprovals: Int
    courseRegistrations: Int
    publishedExams: Int
    examAttempts: Int
    totalFeesAssigned: Float
    totalFeesCollected: Float
    outstandingFees: Float
    assignedCourses: Int
    enrolledStudents: Int
    pendingActivityReviews: Int
    managedExams: Int
    registeredCourses: Int
    completedActivities: Int
    totalActivities: Int
    pendingActivities: Int
    assignedExams: Int
    openExams: Int
    libraryBookCount: Int
    outstandingBalance: Float
    totalFeeItems: Int
    pendingFeeCount: Int
    partialFeeCount: Int
    overdueFeeCount: Int
    paidReceiptCount: Int
  }

  type StudentDashboardProfile {
    status: String!
    completionPercent: Int!
    completedFields: Int!
    totalFields: Int!
    photoUrl: String!
    academicYear: String
    program: String
    rejectionReason: String
    submittedAt: String
    reviewedAt: String
  }

  type StudentDashboardCourse {
    id: Int!
    code: String!
    name: String!
    professorName: String!
    departmentName: String
    academicYear: String!
    duration: String!
    registrationStatus: String!
    progressPercent: Int!
    completedActivities: Int!
    totalActivities: Int!
  }

  type StudentDashboardNextActivity {
    id: Int!
    courseId: Int!
    courseCode: String!
    title: String!
    deadline: String
  }

  type StudentDashboardScheduleItem {
    id: String!
    type: String!
    title: String!
    subtitle: String
    dueAt: String
    dueLabel: String!
    module: String!
    priority: String!
    statusLabel: String!
    route: String!
  }

  type StudentDashboardAnnouncement {
    id: String!
    title: String!
    description: String!
    publishedAt: String!
    isNew: Boolean!
    category: String!
    priority: String!
    route: String!
  }

  type StudentDashboardDetails {
    profile: StudentDashboardProfile!
    academicYear: String
    courseCodes: [String!]!
    activeCourses: [StudentDashboardCourse!]!
    averageCourseProgress: Int!
    nextActivity: StudentDashboardNextActivity
    nextExamTitle: String
    nextExamAt: String
    feePaymentStatus: String!
    nextFeeDueDate: String
    upcomingItems: [StudentDashboardScheduleItem!]!
    announcements: [StudentDashboardAnnouncement!]!
  }

  type DashboardSummary {
    role: UserRole!
    profileStatus: String
    metrics: DashboardMetrics!
    studentDashboard: StudentDashboardDetails
  }

  type UserRecord {
    id: Int!
    username: String!
    email: String!
    role: UserRole!
    userTypeId: Int
    userTypeCode: String!
    userTypeName: String!
    isSuperAdmin: Boolean!
    fullName: String!
    departmentId: Int
    departmentName: String
    departmentCode: String
    isActive: Boolean!
    memberCode: String!
    profileStatus: String!
    createdAt: String!
    updatedAt: String!
  }

  type ProfileApprovalHistoryItem {
    id: Int!
    profileType: ProfileType!
    profileId: Int!
    action: String!
    actorUserId: Int
    actorName: String
    reason: String!
    createdAt: String!
  }

  type AssignedCourseBrief {
    id: Int!
    code: String!
    name: String!
    status: CourseStatus!
  }

  type MyProfile {
    id: Int!
    profileType: String!
    userId: Int!
    username: String!
    email: String!
    fullName: String!
    role: UserRole!
    departmentId: Int
    departmentName: String
    studentCode: String
    professorCode: String
    photoUrl: String!
    phone: String!
    address: String
    program: String
    academicYear: String
    guardianContact: String
    officeLocation: String
    designation: String
    qualification: String
    specialization: String
    bio: String!
    status: ProfileStatus!
    rejectionReason: String!
    isEditable: Boolean!
    submittedAt: String
    reviewedAt: String
    updatedAt: String
    assignedCourses: [AssignedCourseBrief!]!
    history: [ProfileApprovalHistoryItem!]!
  }

  type ReviewProfileItem {
    id: Int!
    profileType: ProfileType!
    userId: Int!
    username: String!
    email: String!
    fullName: String!
    departmentName: String
    code: String!
    program: String
    academicYear: String
    designation: String
    officeLocation: String
    phone: String!
    status: ProfileStatus!
    rejectionReason: String!
    submittedAt: String
    reviewedAt: String
    updatedAt: String!
  }

  type ProfileDecisionResult {
    id: Int!
    profileType: ProfileType!
    status: ProfileStatus!
    rejectionReason: String!
    reviewedAt: String!
  }

  type CourseSummary {
    id: Int!
    code: String!
    name: String!
    description: String!
    departmentId: Int
    departmentName: String
    professorId: Int!
    professorName: String!
    academicYear: String!
    duration: String!
    learningMaterial: String!
    status: CourseStatus!
    isRegistered: Boolean!
    registrationStatus: String
    progressPercent: Int!
    enrolledCount: Int!
    activityCount: Int!
    createdAt: String!
    updatedAt: String!
  }

  type EnrolledStudent {
    id: Int!
    studentId: Int!
    studentName: String!
    studentEmail: String!
    studentCode: String
    status: String!
    progressPercent: Int!
    registeredAt: String!
  }

  type ActivitySubmission {
    id: Int!
    activityId: Int!
    studentId: Int!
    studentName: String!
    studentCode: String
    answers: [String!]!
    status: String!
    marksAwarded: Float
    feedback: String!
    submittedAt: String!
    gradedAt: String
    courseProgressPercent: Int
  }

  type CourseActivity {
    id: Int!
    courseId: Int!
    title: String!
    instructions: String!
    questions: [String!]!
    maxMarks: Float!
    deadline: String!
    isPublished: Boolean!
    createdAt: String!
    mySubmission: ActivitySubmission
    submissions: [ActivitySubmission!]!
  }

  type CourseDetail {
    id: Int!
    code: String!
    name: String!
    description: String!
    departmentId: Int
    departmentName: String
    professorId: Int!
    professorName: String!
    academicYear: String!
    duration: String!
    learningMaterial: String!
    status: CourseStatus!
    isRegistered: Boolean!
    registrationStatus: String
    progressPercent: Int!
    enrolledStudents: [EnrolledStudent!]!
    activities: [CourseActivity!]!
  }

  type CourseRegistrationResult {
    id: Int!
    courseId: Int!
    studentId: Int!
    status: String!
    progressPercent: Int!
    registeredAt: String!
  }

  type LibraryBook {
    id: Int!
    title: String!
    description: String!
    subject: String!
    departmentId: Int
    departmentName: String
    fileName: String!
    fileSizeBytes: Int!
    mimeType: String!
    uploadedBy: Int!
    uploadedByName: String!
    createdAt: String!
    updatedAt: String!
  }

  type FeeSummary {
    totalAssigned: Float!
    totalPaid: Float!
    pendingCount: Int!
    outstandingBalance: Float!
  }

  type FeeAssignment {
    id: Int!
    studentId: Int!
    studentName: String!
    studentCode: String
    assignedBy: Int!
    assignedByName: String!
    title: String!
    description: String!
    amount: Float!
    paidAmount: Float!
    balanceDue: Float!
    dueDate: String!
    status: FeeStatus!
    createdAt: String!
    updatedAt: String!
  }

  type PaymentTransaction {
    id: Int!
    receiptNumber: String!
    feeAssignmentId: Int!
    feeTitle: String!
    studentId: Int!
    studentName: String!
    amount: Float!
    status: PaymentStatus!
    paymentMethodLabel: String!
    isSimulated: Boolean!
    failureReason: String!
    createdAt: String!
  }

  type FeeDashboard {
    summary: FeeSummary!
    fees: [FeeAssignment!]!
    transactions: [PaymentTransaction!]!
  }

  type SimulatedPaymentResult {
    paymentStatus: PaymentStatus!
    message: String!
    transaction: PaymentTransaction!
    fee: FeeAssignment!
  }

  type ExamSummary {
    id: Int!
    courseId: Int!
    courseCode: String!
    courseName: String!
    professorName: String!
    title: String!
    description: String!
    instructions: String!
    durationMinutes: Int!
    startAt: String!
    endAt: String!
    isPublished: Boolean!
    resultsPublished: Boolean!
    questionCount: Int!
    assignedCount: Int!
    attemptCount: Int!
    attemptId: Int
    attemptStatus: ExamAttemptStatus
    totalScore: Float
    maxScore: Float
    submittedAt: String
    createdAt: String!
  }

  type ExamQuestion {
    id: Int!
    orderIndex: Int!
    questionType: ExamQuestionType!
    prompt: String!
    options: [String!]!
    correctAnswer: String
    marks: Float!
  }

  type ExamAnswer {
    id: Int!
    questionId: Int!
    answerText: String!
    isCorrect: Boolean
    marksAwarded: Float
    feedback: String!
  }

  type ExamAttempt {
    id: Int!
    examId: Int!
    studentId: Int!
    studentName: String!
    studentCode: String
    status: ExamAttemptStatus!
    startedAt: String!
    submittedAt: String
    objectiveScore: Float
    subjectiveScore: Float
    totalScore: Float
    maxScore: Float!
    evaluatedAt: String
    answers: [ExamAnswer!]!
  }

  type ExamDetail {
    id: Int!
    courseId: Int!
    courseCode: String!
    courseName: String!
    professorName: String!
    title: String!
    description: String!
    instructions: String!
    durationMinutes: Int!
    startAt: String!
    endAt: String!
    isPublished: Boolean!
    resultsPublished: Boolean!
    assignedStudentIds: [Int!]!
    questions: [ExamQuestion!]!
    myAttempt: ExamAttempt
    attempts: [ExamAttempt!]!
  }

  type SaveProgressResult {
    saved: Boolean!
    attemptId: Int!
  }

  type SubmitExamResult {
    submitted: Boolean!
    attemptStatus: ExamAttemptStatus!
    attemptId: Int!
  }

  type PublishResultsPayload {
    resultsPublished: Boolean!
    examId: Int!
  }

  input UserTypeCreateInput {
    name: String!
    description: String
  }

  input PermissionUpdateItemInput {
    userTypeId: Int!
    permissionKey: String!
    isEnabled: Boolean!
  }

  input PermissionMatrixUpdateInput {
    updates: [PermissionUpdateItemInput!]!
  }

  input UserCreateInput {
    username: String!
    email: String!
    password: String!
    role: UserRole
    userTypeId: Int
    fullName: String!
    departmentId: Int
    isActive: Boolean
    program: String
    academicYear: String
    designation: String
  }

  input UserUpdateInput {
    email: String
    fullName: String
    role: UserRole
    userTypeId: Int
    departmentId: Int
    isActive: Boolean
  }

  input ProfileUpdateInput {
    fullName: String
    photoUrl: String
    phone: String
    address: String
    program: String
    academicYear: String
    guardianContact: String
    officeLocation: String
    designation: String
    qualification: String
    specialization: String
    bio: String
  }

  input CourseCreateInput {
    code: String!
    name: String!
    description: String
    departmentId: Int
    professorId: Int
    academicYear: String
    duration: String
    learningMaterial: String
    status: CourseStatus
  }

  input CourseUpdateInput {
    name: String
    description: String
    departmentId: Int
    professorId: Int
    academicYear: String
    duration: String
    learningMaterial: String
    status: CourseStatus
  }

  input ActivityCreateInput {
    title: String!
    instructions: String
    questions: [String!]!
    maxMarks: Float
    deadline: String
    isPublished: Boolean
  }

  input LibraryUpdateInput {
    title: String
    description: String
    subject: String
  }

  input FeeCreateInput {
    studentId: Int!
    title: String!
    description: String
    amount: Float!
    dueDate: String!
  }

  input FeeUpdateInput {
    title: String
    description: String
    amount: Float
    dueDate: String
  }

  input SimulatedPaymentInput {
    amount: Float!
    outcome: String
    idempotencyKey: String
  }

  input ExamQuestionInput {
    questionType: ExamQuestionType!
    prompt: String!
    options: [String!]
    correctAnswer: String
    marks: Float
  }

  input ExamCreateInput {
    courseId: Int!
    title: String!
    description: String
    instructions: String
    durationMinutes: Int
    startAt: String!
    endAt: String!
    isPublished: Boolean
    assignedStudentIds: [Int!]
    questions: [ExamQuestionInput!]!
  }

  input ExamUpdateInput {
    title: String
    description: String
    instructions: String
    durationMinutes: Int
    startAt: String
    endAt: String
    isPublished: Boolean
    assignedStudentIds: [Int!]
    questions: [ExamQuestionInput!]
  }

  input ExamAnswerInput {
    questionId: Int!
    answerText: String!
  }

  input EvaluateAnswerInput {
    questionId: Int!
    marksAwarded: Float!
    feedback: String
  }

  type Query {
    me: AuthUser!
    departments: [Department!]!
    notifications: [NotificationItem!]!
    dashboardSummary: DashboardSummary!

    userTypes: [UserType!]!
    accessControlMatrix: AccessControlMatrix!

    users(role: UserRole, userTypeId: Int, search: String): [UserRecord!]!
    user(id: Int!): UserRecord!

    myProfile: MyProfile!
    profilesForReview(profileType: ProfileType, status: ProfileStatus): [ReviewProfileItem!]!

    courses: [CourseSummary!]!
    course(id: Int!): CourseDetail!

    libraryBooks(subject: String, search: String): [LibraryBook!]!

    feesDashboard: FeeDashboard!

    exams: [ExamSummary!]!
    exam(id: Int!): ExamDetail!
  }

  type Mutation {
    login(identifier: String!, password: String!): AuthPayload!
    logout: LogoutPayload!

    createUserType(input: UserTypeCreateInput!): UserType!
    updateAccessControlMatrix(input: PermissionMatrixUpdateInput!): AccessControlMatrix!

    createUser(input: UserCreateInput!): UserRecord!
    updateUser(id: Int!, input: UserUpdateInput!): UserRecord!
    resetUserPassword(id: Int!, newPassword: String!): ResetPasswordPayload!
    deleteUser(id: Int!): DeletePayload!

    updateMyProfile(input: ProfileUpdateInput!): MyProfile!
    submitMyProfile: MyProfile!
    approveProfile(profileType: ProfileType!, profileId: Int!, reason: String): ProfileDecisionResult!
    rejectProfile(profileType: ProfileType!, profileId: Int!, reason: String!): ProfileDecisionResult!
    reopenProfile(profileType: ProfileType!, profileId: Int!, reason: String): ProfileDecisionResult!

    createCourse(input: CourseCreateInput!): CourseSummary!
    updateCourse(id: Int!, input: CourseUpdateInput!): CourseSummary!
    deleteCourse(id: Int!): DeletePayload!
    registerForCourse(courseId: Int!): CourseRegistrationResult!
    createActivity(courseId: Int!, input: ActivityCreateInput!): CourseActivity!
    submitActivity(activityId: Int!, answers: [String!]!): ActivitySubmission!
    gradeSubmission(submissionId: Int!, marksAwarded: Float!, feedback: String): ActivitySubmission!

    updateLibraryBook(id: Int!, input: LibraryUpdateInput!): LibraryBook!
    deleteLibraryBook(id: Int!): DeletePayload!

    createFeeAssignment(input: FeeCreateInput!): FeeAssignment!
    updateFeeAssignment(id: Int!, input: FeeUpdateInput!): FeeAssignment!
    processDemoPayment(feeId: Int!, input: SimulatedPaymentInput!): SimulatedPaymentResult!

    createExam(input: ExamCreateInput!): ExamDetail!
    updateExam(id: Int!, input: ExamUpdateInput!): ExamDetail!
    deleteExam(id: Int!): DeletePayload!
    startExamAttempt(examId: Int!): ExamAttempt!
    saveExamProgress(examId: Int!, answers: [ExamAnswerInput!]!): SaveProgressResult!
    submitExamAttempt(examId: Int!, answers: [ExamAnswerInput!]!): SubmitExamResult!
    evaluateExamAttempt(attemptId: Int!, evaluations: [EvaluateAnswerInput!]!): ExamAttempt!
    publishExamResults(examId: Int!): PublishResultsPayload!
  }
`;
