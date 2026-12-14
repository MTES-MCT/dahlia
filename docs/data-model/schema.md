# Diagramme entité-relation (mermaid)

```mermaid
erDiagram
    CaseFile {
        string jurisdictionCode PK
        string caseFileNumber PK
        string title "nullable"
        DateTime creationDate "nullable"
        DateTime depositDate "nullable"
        string type "nullable"
        DateTime estimatedHearingDate "nullable"
        string estimatedHearingPeriod "nullable"
        DateTime earliestInstructionClosingDate "nullable"
        string directoryReference "nullable"
        string directoryComplementaryEmails "array"
        string keywords "array"
        int recipientContactCount "nullable"
        int assignedToLegalEntityDivisionId FK "nullable"
        int jurisdictionId FK "nullable"
        int urgencyId FK
        int lastStatusId FK
        DateTime lastStatusDate
        string lastHearingId FK "nullable"
        string procedureState "nullable"
        string comment "nullable"
        string comDaloNumber "nullable"
        DateTime comedDecisionDate "nullable, date"
        enum comedDecisionSens "nullable, ComedDecisionSens"
        DateTime qualificationValidatedAt "nullable"
        int chamberId FK "nullable"
        int mainClaimantId FK
        int mainDefenderId FK "nullable"
        int lastProducerId FK "nullable"
        DateTime createdAt
        DateTime updatedAt
        DateTime telerecoursSyncAt "nullable"
        DateTime telerecoursUpdatedAt "nullable"
        string telerecoursContentHash "nullable"
    }

    LegalEntityDivision {
        int id PK
        string name
        string shortName UK
    }

    Jurisdiction {
        int id PK
        string name
        string shortName UK "instance Dahlia, ex. TA069bis"
        string jurisdictionCode "tribunal Télérecours, ex. TA069"
        string courtName "tribunal destinataire des mémoires"
        string courtPresidency
        string courtAddress "une ligne par ligne d'adresse"
    }

    Department {
        string code PK "code INSEE, ex. 69, 2A, 971"
        string name
    }

    JurisdictionDepartment {
        int jurisdictionId PK, FK
        string departmentCode PK, FK
    }

    DefenseBriefSettings {
        string departmentCode PK,FK
        enum prefectCivility "MONSIEUR | MADAME"
        string prefectDesignation "multi-ligne"
        enum issuingDirection "DDETS | DDETSPP | OTHER"
        string issuingDirectionOther
        string directionAddress
        string directionEmail
        string directionPhone
        datetime updatedAt
        string updatedById FK "nullable"
    }

    Urgency {
        int id PK
        string key "nullable"
        string description
        string colorHexadecimalCode
    }

    Status {
        int id PK
        string label
        string category
        int groupId
    }

    Chamber {
        string jurisdictionCode PK
        int id PK
        string name
    }

    Hearing {
        string jurisdictionCode PK
        string hearingId PK
        DateTime convocationDate
        string room
        DateTime creationDate "nullable"
        DateTime modificationDates "array"
        int lastConclusionId FK "nullable, scoped by hearingId"
    }

    CaseFileHearing {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        string hearingId PK "FK"
    }

    Tag {
        int id PK
        string label UK
        string color "accentuation DSFR (fr-badge--couleur)"
        DateTime createdAt
        DateTime updatedAt
    }

    CaseFileTag {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        int tagId PK "FK"
        DateTime createdAt
    }

    FieldChange {
        int id PK
        string jurisdictionCode
        enum model "CaseFile | AttachedFile"
        string modelId "caseFileNumber | encodedFileId (pas de FK)"
        string field "litigationType | rightType | summary | dahliaName"
        string previousValue "nullable"
        string newValue
        string origin "id de règle | user | scraper | script"
        DateTime changedAt
    }

    Conclusion {
        string jurisdictionCode PK "FK"
        string hearingId PK "FK"
        int id PK
        string conclusionSense
        DateTime publicationDate
        string author "nullable"
        int conclusionOperativePartId FK "nullable"
    }

    ConclusionOperativePart {
        int id PK
        string label UK
    }

    Actor {
        string jurisdictionCode PK
        int id PK
        string firstName "nullable"
        string lastName "nullable"
        string lastFirstName "nullable"
        string firstLastName "nullable"
        string legalPersonName "nullable"
        string legalEntityName "nullable"
        int legalEntityId "nullable"
        ActorType actorType
        string qualityCode FK
    }

    Quality {
        string code PK
        string name UK
    }

    Measure {
        string code PK
        string label
        string type
        bool isImportant
        string family "nullable"
    }

    CaseFileEvent {
        string jurisdictionCode PK "FK"
        int id PK
        int subEventId
        DateTime eventDate
        string deadlineLabel "nullable"
        DateTime receiptDate "nullable"
        DateTime instructionClosingDate "nullable"
        string comment "nullable"
        bool hasAttachment
        bool generateAR
        int nbEventFile
        bool piecesNonDownloadable "nullable"
        int relatedEventCount
        string caseFileNumber FK
        string measureCode FK
        int actorId FK "nullable"
    }

    FileFamilyType {
        string code PK
        string label
    }

    AttachedFile {
        string jurisdictionCode PK "FK"
        string encodedFileId PK
        string originalFileName
        string fileName
        string mimeType
        string documentType
        int subEventId
        int receiptAcknowledgmentId "nullable"
        string receiptAcknowledgmentType "nullable"
        string fileTypeLabel
        DateTime eventCreationDate
        string dahliaName "nullable"
        string comment "nullable"
        boolean isFavorite
        AttachedFileDahliaType dahliaType "nullable"
        string caseFileNumber FK
        int eventId FK
        string fileFamilyTypeCode FK
        DateTime createdAt
        DateTime updatedAt "écrit par le code, pas @updatedAt"
        DateTime telerecoursUpdatedAt "nullable"
    }

    AttachedFileInterpretation {
        int id PK
        string jurisdictionCode FK
        string encodedFileId FK
        enum status "SUCCESS | FAILED | SKIPPED"
        string documentType "nullable, classification DocumentIA"
        float confidence "nullable"
        json metadata "nullable, champs extraits"
        json rawResult "nullable"
        string errorMessage "nullable"
        string workflowId
        string executionId "nullable"
        DateTime createdAt
        DateTime updatedAt
    }

    RelatedCaseFile {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        string relatedCaseFileNumber PK "FK"
    }

    LastDecisionReading {
        string jurisdictionCode PK "FK"
        string caseFileNumber PK "FK"
        DateTime readingDate
        DateTime notificationDate "nullable"
        string nature "nullable"
        string operativePart "nullable"
    }

    User {
        string id PK
        string name
        string email UK
        boolean emailVerified
        string image "nullable"
        string firstName "nullable"
        string lastName "nullable"
        boolean isValidated "défaut false (autorisation)"
        boolean isAdmin "défaut false (accès /admin)"
        DateTime createdAt
        DateTime updatedAt
    }

    UserJurisdictionScope {
        string userId PK "FK"
        int jurisdictionId PK "FK"
        DateTime createdAt
    }

    SavedSearch {
        int id PK
        string userId FK "unique avec name"
        string name
        string query "recherche dahliaq brute"
        string statusGroup "onglet : en_cours, termine, tous"
        DateTime createdAt
        DateTime updatedAt
    }

    TelerecoursSyncRateLimit {
        string key PK "user id préfixé"
        int points
        bigint expire "nullable, epoch ms"
    }

    LegalEntityDivision ||--o{ CaseFile : "assignedTo"
    Jurisdiction        ||--o{ CaseFile : "scrapedFrom"
    User                ||--o{ UserJurisdictionScope : "périmètre de droit"
    Jurisdiction        ||--o{ UserJurisdictionScope : "périmètre de droit"
    Department          ||--o| DefenseBriefSettings : "configuration des mémoires"
    User                |o--o{ DefenseBriefSettings : "updatedBy"
    Jurisdiction        ||--o{ JurisdictionDepartment : "couvre"
    Department          ||--o{ JurisdictionDepartment : "couvert par"
    User                ||--o{ SavedSearch : "recherches sauvegardées"
    Urgency             ||--o{ CaseFile : "has urgency"
    Status              ||--o{ CaseFile : "lastStatus"
    Chamber             ||--o{ CaseFile : "chamber"
    CaseFile            |o--o| Hearing  : "lastHearing"
    CaseFile            ||--o{ CaseFileHearing : "caseFileHearings"
    Hearing             ||--o{ CaseFileHearing : "caseFiles"
    CaseFile            ||--o{ CaseFileTag : "caseFileTags"
    Tag                 ||--o{ CaseFileTag : "dossiers étiquetés"
    CaseFile            ||--o{ FieldChange : "model=CaseFile (polymorphe, sans FK)"
    AttachedFile        ||--o{ FieldChange : "model=AttachedFile (polymorphe, sans FK)"
    Actor               ||--o{ CaseFile : "mainClaimant"
    Actor               ||--o{ CaseFile : "mainDefender"
    Actor               |o--o{ CaseFile : "lastProducer"
    Hearing             |o--o| Conclusion : "lastConclusion"
    Hearing             ||--o{ Conclusion : "conclusions"
    ConclusionOperativePart |o--o{ Conclusion : "operativePart"
    Quality             ||--o{ Actor    : "has quality"
    CaseFile            ||--o{ CaseFileEvent : "events"
    Measure             ||--o{ CaseFileEvent : "type"
    Actor               |o--o{ CaseFileEvent : "actor"
    CaseFile            ||--o{ AttachedFile : "attachedFiles"
    CaseFileEvent       ||--o{ AttachedFile : "event"
    FileFamilyType      ||--o{ AttachedFile : "family"
    AttachedFile        ||--o| AttachedFileInterpretation : "interpretation"
    CaseFile            ||--o{ RelatedCaseFile : "source"
    CaseFile            ||--o{ RelatedCaseFile : "target"
    CaseFile            |o--o| LastDecisionReading : "lastDecisionReading"
```
