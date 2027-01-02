import { gql } from "@apollo/client";

export const ME_QUERY = gql`
  query Me {
    me {
      id
      username
      email
      role
      baseRole
      userTypeId
      userTypeCode
      userTypeName
      isSuperAdmin
      permissions
      fullName
      departmentId
      departmentName
      departmentCode
      isActive
    }
  }
`;

export const LOGIN_MUTATION = gql`
  mutation Login($identifier: String!, $password: String!) {
    login(identifier: $identifier, password: $password) {
      accessToken
      tokenType
      user {
        id
        username
        email
        role
        baseRole
        userTypeId
        userTypeCode
        userTypeName
        isSuperAdmin
        permissions
        fullName
        departmentId
        departmentName
        departmentCode
        isActive
      }
    }
  }
`;

export const LOGOUT_MUTATION = gql`
  mutation Logout {
    logout {
      loggedOut
    }
  }
`;

export const CHANGE_MY_PASSWORD_MUTATION = gql`
  mutation ChangeMyPassword($currentPassword: String!, $newPassword: String!) {
    changeMyPassword(
      currentPassword: $currentPassword
      newPassword: $newPassword
    ) {
      changed
      userId
    }
  }
`;

export const DEPARTMENTS_QUERY = gql`
  query Departments {
    departments {
      id
      code
      name
    }
  }
`;

export const DEPARTMENTS_MANAGEMENT_QUERY = gql`
  query DepartmentsManagement {
    departments {
      id
      code
      name
      userCount
      courseCount
      libraryBookCount
      createdAt
    }
  }
`;

export const CREATE_DEPARTMENT_MUTATION = gql`
  mutation CreateDepartment($input: DepartmentCreateInput!) {
    createDepartment(input: $input) {
      id
      code
      name
      userCount
      courseCount
      libraryBookCount
      createdAt
    }
  }
`;

export const UPDATE_DEPARTMENT_MUTATION = gql`
  mutation UpdateDepartment($id: Int!, $input: DepartmentUpdateInput!) {
    updateDepartment(id: $id, input: $input) {
      id
      code
      name
      userCount
      courseCount
      libraryBookCount
      createdAt
    }
  }
`;

export const DELETE_DEPARTMENT_MUTATION = gql`
  mutation DeleteDepartment($id: Int!) {
    deleteDepartment(id: $id) {
      deleted
      id
    }
  }
`;

export const NOTIFICATIONS_QUERY = gql`
  query Notifications {
    notifications {
      id
      severity
      title
      detail
      route
    }
  }
`;

export const DASHBOARD_SUMMARY_QUERY = gql`
  query DashboardSummary {
    dashboardSummary {
      role
      profileStatus
      metrics {
        totalStudents
        totalProfessors
        totalCourses
        pendingProfileApprovals
        courseRegistrations
        publishedExams
        examAttempts
        totalFeesAssigned
        totalFeesCollected
        outstandingFees
        assignedCourses
        enrolledStudents
        pendingActivityReviews
        managedExams
        registeredCourses
        completedActivities
        totalActivities
        pendingActivities
        assignedExams
        openExams
        libraryBookCount
        outstandingBalance
        totalFeeItems
        pendingFeeCount
        partialFeeCount
        overdueFeeCount
        paidReceiptCount
      }
      studentDashboard {
        profile {
          status
          completionPercent
          completedFields
          totalFields
          photoUrl
          academicYear
          program
          rejectionReason
          submittedAt
          reviewedAt
        }
        academicYear
        courseCodes
        averageCourseProgress
        activeCourses {
          id
          code
          name
          professorName
          departmentName
          academicYear
          duration
          registrationStatus
          progressPercent
          completedActivities
          totalActivities
        }
        nextActivity {
          id
          courseId
          courseCode
          title
          deadline
        }
        nextExamTitle
        nextExamAt
        feePaymentStatus
        nextFeeDueDate
        upcomingItems {
          id
          type
          title
          subtitle
          dueAt
          dueLabel
          module
          priority
          statusLabel
          route
        }
        announcements {
          id
          title
          description
          publishedAt
          isNew
          category
          priority
          route
        }
      }
      hodDashboard {
        departmentName
        departmentCode
        totalDepartments
        totalUserTypes
        activeUsersCount
        libraryBookCount
        attendanceRatePercent
        performance {
          overallPercent
          passedPercent
          failedPercent
          evaluatedAttempts
          feeCollectionPercent
          activeCourseCount
        }
        recentActivities {
          id
          type
          title
          subtitle
          timestampLabel
          category
          priority
          statusLabel
          route
        }
        courses {
          id
          code
          name
          professorName
          departmentName
          academicYear
          duration
          enrolledStudents
          activityCount
          pendingReviews
          averageProgress
        }
      }
      professorDashboard {
        profileStatus
        academicYear
        departmentName
        gradedSubmissions
        totalSubmissions
        libraryBookCount
        upcomingClasses {
          id
          type
          title
          subtitle
          timestampLabel
          category
          priority
          statusLabel
          route
        }
        recentUpdates {
          id
          type
          title
          subtitle
          timestampLabel
          category
          priority
          statusLabel
          route
        }
        myCourses {
          id
          code
          name
          professorName
          departmentName
          academicYear
          duration
          enrolledStudents
          activityCount
          pendingReviews
          averageProgress
        }
      }
    }
  }
`;

export const USERS_QUERY = gql`
  query Users($role: UserRole, $userTypeId: Int, $search: String) {
    users(role: $role, userTypeId: $userTypeId, search: $search) {
      id
      username
      email
      role
      userTypeId
      userTypeCode
      userTypeName
      isSuperAdmin
      fullName
      departmentId
      departmentName
      departmentCode
      isActive
      memberCode
      profileStatus
      createdAt
      updatedAt
    }
  }
`;

export const USER_QUERY = gql`
  query User($id: Int!) {
    user(id: $id) {
      id
      username
      email
      role
      userTypeId
      userTypeCode
      userTypeName
      isSuperAdmin
      fullName
      departmentId
      departmentName
      departmentCode
      isActive
      memberCode
      profileStatus
    }
  }
`;

export const CREATE_USER_MUTATION = gql`
  mutation CreateUser($input: UserCreateInput!) {
    createUser(input: $input) {
      id
      username
      email
      role
      fullName
    }
  }
`;

export const UPDATE_USER_MUTATION = gql`
  mutation UpdateUser($id: Int!, $input: UserUpdateInput!) {
    updateUser(id: $id, input: $input) {
      id
      username
      email
      role
      fullName
      isActive
    }
  }
`;

export const RESET_USER_PASSWORD_MUTATION = gql`
  mutation ResetUserPassword($id: Int!, $newPassword: String!) {
    resetUserPassword(id: $id, newPassword: $newPassword) {
      reset
      userId
    }
  }
`;

export const DELETE_USER_MUTATION = gql`
  mutation DeleteUser($id: Int!) {
    deleteUser(id: $id) {
      deleted
      id
    }
  }
`;

export const MY_PROFILE_QUERY = gql`
  query MyProfile {
    myProfile {
      id
      profileType
      userId
      username
      email
      fullName
      role
      departmentId
      departmentName
      studentCode
      professorCode
      photoUrl
      phone
      address
      program
      academicYear
      guardianContact
      officeLocation
      designation
      qualification
      specialization
      bio
      status
      rejectionReason
      isEditable
      submittedAt
      reviewedAt
      updatedAt
      assignedCourses {
        id
        code
        name
        status
      }
      history {
        id
        action
        actorName
        reason
        createdAt
      }
    }
  }
`;

export const UPDATE_MY_PROFILE_MUTATION = gql`
  mutation UpdateMyProfile($input: ProfileUpdateInput!) {
    updateMyProfile(input: $input) {
      id
      fullName
      photoUrl
      bio
      status
      isEditable
      updatedAt
    }
  }
`;

export const SUBMIT_MY_PROFILE_MUTATION = gql`
  mutation SubmitMyProfile {
    submitMyProfile {
      id
      status
      isEditable
      submittedAt
    }
  }
`;

export const PROFILES_FOR_REVIEW_QUERY = gql`
  query ProfilesForReview($profileType: ProfileType, $status: ProfileStatus) {
    profilesForReview(profileType: $profileType, status: $status) {
      id
      profileType
      userId
      username
      email
      fullName
      departmentName
      code
      program
      academicYear
      designation
      officeLocation
      phone
      status
      rejectionReason
      submittedAt
      reviewedAt
      updatedAt
    }
  }
`;

export const APPROVE_PROFILE_MUTATION = gql`
  mutation ApproveProfile($profileType: ProfileType!, $profileId: Int!, $reason: String) {
    approveProfile(profileType: $profileType, profileId: $profileId, reason: $reason) {
      id
      status
      reviewedAt
    }
  }
`;

export const REJECT_PROFILE_MUTATION = gql`
  mutation RejectProfile($profileType: ProfileType!, $profileId: Int!, $reason: String!) {
    rejectProfile(profileType: $profileType, profileId: $profileId, reason: $reason) {
      id
      status
      rejectionReason
      reviewedAt
    }
  }
`;

export const REOPEN_PROFILE_MUTATION = gql`
  mutation ReopenProfile($profileType: ProfileType!, $profileId: Int!, $reason: String) {
    reopenProfile(profileType: $profileType, profileId: $profileId, reason: $reason) {
      id
      status
      reviewedAt
    }
  }
`;

export const COURSES_QUERY = gql`
  query Courses {
    courses {
      id
      code
      name
      description
      departmentId
      departmentName
      professorId
      professorName
      academicYear
      duration
      learningMaterial
      status
      isRegistered
      registrationStatus
      progressPercent
      enrolledCount
      activityCount
      createdAt
      updatedAt
    }
  }
`;

export const COURSE_DETAIL_QUERY = gql`
  query Course($id: Int!) {
    course(id: $id) {
      id
      code
      name
      description
      departmentId
      departmentName
      professorId
      professorName
      academicYear
      duration
      learningMaterial
      status
      isRegistered
      registrationStatus
      progressPercent
      enrolledStudents {
        id
        studentId
        studentName
        studentEmail
        studentCode
        status
        progressPercent
        registeredAt
      }
      activities {
        id
        courseId
        title
        instructions
        contentMarkdown
        attachmentFileName
        attachmentSizeBytes
        questions
        maxMarks
        deadline
        isPublished
        createdAt
        mySubmission {
          id
          answers
          writtenResponse
          submissionFileName
          submissionSizeBytes
          isLate
          status
          marksAwarded
          feedback
          submittedAt
          gradedAt
        }
        submissions {
          id
          studentId
          studentName
          studentCode
          answers
          writtenResponse
          submissionFileName
          submissionSizeBytes
          isLate
          status
          marksAwarded
          feedback
          submittedAt
          gradedAt
        }
      }
    }
  }
`;

export const CREATE_COURSE_MUTATION = gql`
  mutation CreateCourse($input: CourseCreateInput!) {
    createCourse(input: $input) {
      id
      code
      name
    }
  }
`;

export const UPDATE_COURSE_MUTATION = gql`
  mutation UpdateCourse($id: Int!, $input: CourseUpdateInput!) {
    updateCourse(id: $id, input: $input) {
      id
      code
      name
      status
    }
  }
`;

export const DELETE_COURSE_MUTATION = gql`
  mutation DeleteCourse($id: Int!) {
    deleteCourse(id: $id) {
      deleted
      id
    }
  }
`;

export const REGISTER_FOR_COURSE_MUTATION = gql`
  mutation RegisterForCourse($courseId: Int!) {
    registerForCourse(courseId: $courseId) {
      id
      courseId
      status
      progressPercent
    }
  }
`;

export const CREATE_ACTIVITY_MUTATION = gql`
  mutation CreateActivity($courseId: Int!, $input: ActivityCreateInput!) {
    createActivity(courseId: $courseId, input: $input) {
      id
      title
    }
  }
`;

export const SUBMIT_ACTIVITY_MUTATION = gql`
  mutation SubmitActivity($activityId: Int!, $answers: [String!]!) {
    submitActivity(activityId: $activityId, answers: $answers) {
      id
      status
      courseProgressPercent
    }
  }
`;

export const GRADE_SUBMISSION_MUTATION = gql`
  mutation GradeSubmission($submissionId: Int!, $marksAwarded: Float!, $feedback: String, $status: String) {
    gradeSubmission(submissionId: $submissionId, marksAwarded: $marksAwarded, feedback: $feedback, status: $status) {
      id
      status
      marksAwarded
      feedback
    }
  }
`;

export const LIBRARY_BOOKS_QUERY = gql`
  query LibraryBooks($subject: String, $search: String) {
    libraryBooks(subject: $subject, search: $search) {
      id
      title
      description
      subject
      departmentId
      departmentName
      fileName
      fileSizeBytes
      mimeType
      uploadedBy
      uploadedByName
      createdAt
      updatedAt
    }
  }
`;

export const UPDATE_LIBRARY_BOOK_MUTATION = gql`
  mutation UpdateLibraryBook($id: Int!, $input: LibraryUpdateInput!) {
    updateLibraryBook(id: $id, input: $input) {
      id
      title
      subject
    }
  }
`;

export const DELETE_LIBRARY_BOOK_MUTATION = gql`
  mutation DeleteLibraryBook($id: Int!) {
    deleteLibraryBook(id: $id) {
      deleted
      id
    }
  }
`;

export const FEES_DASHBOARD_QUERY = gql`
  query FeesDashboard {
    feesDashboard {
      summary {
        totalAssigned
        totalPaid
        pendingCount
        outstandingBalance
      }
      fees {
        id
        studentId
        studentName
        studentCode
        assignedByName
        title
        description
        amount
        paidAmount
        balanceDue
        dueDate
        status
        createdAt
      }
      transactions {
        id
        receiptNumber
        feeAssignmentId
        feeTitle
        studentId
        studentName
        amount
        status
        paymentMethodLabel
        isSimulated
        failureReason
        createdAt
      }
    }
  }
`;

export const CREATE_FEE_MUTATION = gql`
  mutation CreateFeeAssignment($input: FeeCreateInput!) {
    createFeeAssignment(input: $input) {
      id
      title
      amount
    }
  }
`;

export const UPDATE_FEE_MUTATION = gql`
  mutation UpdateFeeAssignment($id: Int!, $input: FeeUpdateInput!) {
    updateFeeAssignment(id: $id, input: $input) {
      id
      title
      amount
      status
    }
  }
`;

export const PROCESS_DEMO_PAYMENT_MUTATION = gql`
  mutation ProcessDemoPayment($feeId: Int!, $input: SimulatedPaymentInput!) {
    processDemoPayment(feeId: $feeId, input: $input) {
      paymentStatus
      message
      transaction {
        id
        receiptNumber
        amount
        status
        isSimulated
        failureReason
        createdAt
      }
      fee {
        id
        paidAmount
        balanceDue
        status
      }
    }
  }
`;

export const EXAMS_QUERY = gql`
  query Exams {
    exams {
      id
      courseId
      courseCode
      courseName
      professorName
      title
      description
      instructions
      durationMinutes
      startAt
      endAt
      isPublished
      resultsPublished
      questionCount
      assignedCount
      attemptCount
      attemptId
      attemptStatus
      totalScore
      maxScore
      submittedAt
      createdAt
    }
  }
`;

export const EXAM_DETAIL_QUERY = gql`
  query Exam($id: Int!) {
    exam(id: $id) {
      id
      courseId
      courseCode
      courseName
      professorName
      title
      description
      instructions
      durationMinutes
      startAt
      endAt
      isPublished
      resultsPublished
      assignedStudentIds
      questions {
        id
        orderIndex
        questionType
        prompt
        options
        correctAnswer
        marks
      }
      myAttempt {
        id
        status
        startedAt
        submittedAt
        objectiveScore
        subjectiveScore
        totalScore
        maxScore
        evaluatedAt
        answers {
          id
          questionId
          answerText
          isCorrect
          marksAwarded
          feedback
        }
      }
      attempts {
        id
        studentId
        studentName
        studentCode
        status
        startedAt
        submittedAt
        objectiveScore
        subjectiveScore
        totalScore
        maxScore
        evaluatedAt
        answers {
          id
          questionId
          answerText
          isCorrect
          marksAwarded
          feedback
        }
      }
    }
  }
`;

export const CREATE_EXAM_MUTATION = gql`
  mutation CreateExam($input: ExamCreateInput!) {
    createExam(input: $input) {
      id
      title
    }
  }
`;

export const UPDATE_EXAM_MUTATION = gql`
  mutation UpdateExam($id: Int!, $input: ExamUpdateInput!) {
    updateExam(id: $id, input: $input) {
      id
      title
    }
  }
`;

export const DELETE_EXAM_MUTATION = gql`
  mutation DeleteExam($id: Int!) {
    deleteExam(id: $id) {
      deleted
      id
    }
  }
`;

export const START_EXAM_ATTEMPT_MUTATION = gql`
  mutation StartExamAttempt($examId: Int!) {
    startExamAttempt(examId: $examId) {
      id
      status
      startedAt
    }
  }
`;

export const SAVE_EXAM_PROGRESS_MUTATION = gql`
  mutation SaveExamProgress($examId: Int!, $answers: [ExamAnswerInput!]!) {
    saveExamProgress(examId: $examId, answers: $answers) {
      saved
      attemptId
    }
  }
`;

export const SUBMIT_EXAM_ATTEMPT_MUTATION = gql`
  mutation SubmitExamAttempt($examId: Int!, $answers: [ExamAnswerInput!]!) {
    submitExamAttempt(examId: $examId, answers: $answers) {
      submitted
      attemptStatus
      attemptId
    }
  }
`;

export const EVALUATE_EXAM_ATTEMPT_MUTATION = gql`
  mutation EvaluateExamAttempt($attemptId: Int!, $evaluations: [EvaluateAnswerInput!]!) {
    evaluateExamAttempt(attemptId: $attemptId, evaluations: $evaluations) {
      id
      status
      totalScore
      maxScore
    }
  }
`;

export const PUBLISH_EXAM_RESULTS_MUTATION = gql`
  mutation PublishExamResults($examId: Int!) {
    publishExamResults(examId: $examId) {
      resultsPublished
      examId
    }
  }
`;

export const USER_TYPES_QUERY = gql`
  query UserTypes {
    userTypes {
      id
      code
      name
      description
      baseRole
      isSystem
      isSuperAdmin
      isActive
      displayOrder
      createdAt
    }
  }
`;

export const CREATE_USER_TYPE_MUTATION = gql`
  mutation CreateUserType($input: UserTypeCreateInput!) {
    createUserType(input: $input) {
      id
      code
      name
      description
      baseRole
      isSystem
      isSuperAdmin
      isActive
      displayOrder
      createdAt
    }
  }
`;

export const ACCESS_CONTROL_MATRIX_QUERY = gql`
  query AccessControlMatrix {
    accessControlMatrix {
      userTypes {
        id
        code
        name
        description
        baseRole
        isSystem
        isSuperAdmin
        isActive
        displayOrder
      }
      permissions {
        id
        permissionKey
        module
        moduleLabel
        feature
        description
        displayOrder
        superAdminOnly
      }
      entries {
        userTypeId
        permissionKey
        isEnabled
      }
    }
  }
`;

export const UPDATE_ACCESS_CONTROL_MATRIX_MUTATION = gql`
  mutation UpdateAccessControlMatrix($input: PermissionMatrixUpdateInput!) {
    updateAccessControlMatrix(input: $input) {
      userTypes {
        id
        code
        name
        description
        baseRole
        isSystem
        isSuperAdmin
        isActive
        displayOrder
      }
      permissions {
        id
        permissionKey
        module
        moduleLabel
        feature
        description
        displayOrder
        superAdminOnly
      }
      entries {
        userTypeId
        permissionKey
        isEnabled
      }
    }
  }
`;


export const UPDATE_ACTIVITY_MUTATION = gql`
  mutation UpdateActivity($activityId: Int!, $input: ActivityUpdateInput!) {
    updateActivity(activityId: $activityId, input: $input) {
      id
      title
      isPublished
    }
  }
`;

export const ACADEMIC_HIERARCHY_OVERVIEW_QUERY = gql`
  query AcademicHierarchyOverview {
    academicHierarchyOverview {
      scope
      kpis {
        totalHods
        totalDepartments
        totalProfessors
        totalCourses
        totalStudents
      }
      hods {
        hodId
        hodName
        hodEmail
        hodUsername
        photoUrl
        departmentId
        departmentName
        departmentCode
        professorCount
        courseCount
        studentCount
      }
    }
  }
`;

export const DEPARTMENT_PROFESSORS_QUERY = gql`
  query DepartmentProfessors($departmentId: Int) {
    departmentProfessors(departmentId: $departmentId) {
      department {
        id
        code
        name
      }
      hodName
      hodEmail
      professors {
        professorId
        fullName
        email
        professorCode
        designation
        photoUrl
        departmentId
        departmentName
        subjectCount
        subjectCodes
        enrolledStudentCount
        materialCount
        assignmentCount
        examCount
      }
    }
  }
`;

export const PROFESSOR_ACADEMIC_OVERVIEW_QUERY = gql`
  query ProfessorAcademicOverview(
    $professorId: Int
    $courseId: Int
    $search: String
    $page: Int
    $pageSize: Int
  ) {
    professorAcademicOverview(
      professorId: $professorId
      courseId: $courseId
      search: $search
      page: $page
      pageSize: $pageSize
    ) {
      professor {
        professorId
        fullName
        email
        professorCode
        designation
        photoUrl
        departmentId
        departmentName
        departmentCode
      }
      uniqueStudentCount
      subjects {
        courseId
        code
        name
        academicYear
        enrolledCount
        materialCount
        assignmentCount
        examCount
        assignmentCompletionPercent
      }
      students {
        studentId
        studentName
        studentCode
        studentEmail
        photoUrl
        departmentName
        program
        academicYear
        courseId
        courseCode
        courseName
        notesProgressPercent
        completedAssignments
        totalAssignments
        assignmentCompletionPercent
        completedExams
        totalExams
        examCompletionPercent
        overallProgressPercent
      }
      totalStudentRows
      page
      pageSize
    }
  }
`;

export const STUDENT_ACADEMIC_ANALYSIS_QUERY = gql`
  query StudentAcademicAnalysis($studentId: Int!, $professorId: Int, $courseId: Int) {
    studentAcademicAnalysis(
      studentId: $studentId
      professorId: $professorId
      courseId: $courseId
    ) {
      student {
        studentId
        fullName
        studentCode
        email
        photoUrl
        departmentName
        program
        academicYear
        selectedSubject
        professorName
      }
      materials {
        materialId
        courseId
        courseCode
        title
        kind
        uploadDate
        totalPages
        pagesRead
        lastPageViewed
        progressPercent
        status
      }
      assignments {
        activityId
        courseId
        courseCode
        title
        createdAt
        deadline
        maxMarks
        submissionId
        status
        submittedAt
        submissionFileName
        marksAwarded
        feedback
      }
      exams {
        examId
        courseId
        courseCode
        courseName
        title
        questionCount
        examDate
        submissionStatus
        evaluationStatus
        resultsPublished
        marksAwarded
        maxScore
      }
      summary {
        totalNotes
        notesCompletionPercent
        totalAssignments
        completedAssignments
        pendingAssignments
        totalExams
        completedExams
        evaluationsPending
        publishedExamResults
      }
    }
  }
`;

export const COURSE_MATERIALS_QUERY = gql`
  query CourseMaterials($courseId: Int!) {
    courseMaterials(courseId: $courseId) {
      id
      courseId
      title
      description
      kind
      fileName
      mimeType
      fileSizeBytes
      totalPages
      isPublished
      uploadedByName
      createdAt
      updatedAt
      myProgress {
        pagesReadCount
        totalPages
        lastPageViewed
        progressPercent
        status
        lastViewedAt
      }
      averageProgressPercent
      studentsStartedCount
    }
  }
`;

export const UPDATE_COURSE_MATERIAL_MUTATION = gql`
  mutation UpdateCourseMaterial($materialId: Int!, $input: CourseMaterialUpdateInput!) {
    updateCourseMaterial(materialId: $materialId, input: $input) {
      id
      title
      description
      isPublished
      updatedAt
    }
  }
`;

export const DELETE_COURSE_MATERIAL_MUTATION = gql`
  mutation DeleteCourseMaterial($materialId: Int!) {
    deleteCourseMaterial(materialId: $materialId) {
      deleted
      id
    }
  }
`;

export const RECORD_MATERIAL_PAGE_PROGRESS_MUTATION = gql`
  mutation RecordMaterialPageProgress($input: RecordMaterialPageProgressInput!) {
    recordMaterialPageProgress(input: $input) {
      materialId
      pagesReadCount
      totalPages
      lastPageViewed
      progressPercent
      status
      lastViewedAt
    }
  }
`;

export const NOTICES_QUERY = gql`
  query Notices(
    $category: String
    $departmentId: Int
    $search: String
    $pinnedOnly: Boolean
    $includeExpired: Boolean
  ) {
    notices(
      category: $category
      departmentId: $departmentId
      search: $search
      pinnedOnly: $pinnedOnly
      includeExpired: $includeExpired
    ) {
      id
      title
      description
      category
      targetAudience
      departmentId
      departmentName
      courseId
      courseCode
      courseName
      isPinned
      isExpired
      publishedAt
      expiresAt
      attachmentName
      attachmentMime
      attachmentBytes
      createdBy
      createdByName
      createdByRole
      canManage
      createdAt
      updatedAt
    }
  }
`;

export const NOTICE_QUERY = gql`
  query Notice($id: Int!) {
    notice(id: $id) {
      id
      title
      description
      category
      targetAudience
      departmentId
      departmentName
      courseId
      courseCode
      courseName
      isPinned
      isExpired
      publishedAt
      expiresAt
      attachmentName
      attachmentMime
      attachmentBytes
      createdBy
      createdByName
      createdByRole
      canManage
      createdAt
      updatedAt
    }
  }
`;

export const CREATE_NOTICE_MUTATION = gql`
  mutation CreateNotice($input: NoticeCreateInput!) {
    createNotice(input: $input) {
      id
      title
      category
      isPinned
    }
  }
`;

export const UPDATE_NOTICE_MUTATION = gql`
  mutation UpdateNotice($id: Int!, $input: NoticeUpdateInput!) {
    updateNotice(id: $id, input: $input) {
      id
      title
      category
      isPinned
    }
  }
`;

export const DELETE_NOTICE_MUTATION = gql`
  mutation DeleteNotice($id: Int!) {
    deleteNotice(id: $id) {
      deleted
      id
    }
  }
`;
