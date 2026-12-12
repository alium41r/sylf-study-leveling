// Cambridge International AS & A Level Computer Science 9618, syllabus for examination from 2021 (Papers 1 to 4), as chapters,
// subtopics and concepts. Chapters follow the syllabus sections: AS theory (1–8) is Paper 1, AS problem-solving and programming
// (9–12) is Paper 2, A Level theory (13–18, with the theory of 19–20) is Paper 3, and A Level programming (19–20, built on 9–12)
// is Paper 4. Concepts are written as things a question asks a student to do. Append-only: see ./types.ts.
import { buildPaper, type SubjectSyllabus } from "./types";

export const SYLLABUS_9618: SubjectSyllabus = {
  code: "9618",
  edition: "for examination from 2021",
  firstYear: 2021,
  papers: [
    buildPaper("9618", "1", "Theory Fundamentals", 90, 75, [
      ["Information representation", 3, 2, [
        ["Number systems", [
          "Convert between binary, denary and hexadecimal",
          "Use one's and two's complement for negative binary integers, and add or subtract in binary",
          "Explain overflow",
          "Use binary coded decimal (BCD) and describe its uses",
          "Use binary prefixes (kibi, mebi, gibi, tebi) and decimal prefixes (kilo, mega, giga, tera)",
        ]],
        ["Character sets", ["Describe ASCII, extended ASCII and Unicode, and why Unicode is needed"]],
        ["Bitmap and vector graphics", [
          "Explain pixel, resolution, colour depth and image file header",
          "Calculate the file size of a bitmap image",
          "Describe a vector graphic (drawing objects, properties, drawing list) and choose bitmap or vector for a task",
        ]],
        ["Sound", ["Explain sampling rate, sampling resolution and their effect on quality and file size", "Calculate the file size of a sound file"]],
        ["Compression", ["Explain lossy and lossless compression and justify a choice", "Use run-length encoding (RLE)"]],
      ]],
      ["Communication", 3, 2, [
        ["Networks", [
          "Describe LAN and WAN, client-server and peer-to-peer networks, and thin and thick clients",
          "Describe bus, star, mesh and hybrid topologies",
          "Describe public and private cloud computing, with benefits and drawbacks",
          "Compare wired and wireless networks, and copper cable, fibre-optic cable, radio waves, microwaves and satellites",
        ]],
        ["Network hardware", ["Describe the role of a switch, router, server, NIC, WNIC, WAP, hub, repeater and bridge", "Describe Ethernet and CSMA/CD"]],
        ["The internet", [
          "Explain the difference between the internet and the World Wide Web",
          "Describe IPv4 and IPv6 addressing, subnetting, public and private addresses, and static and dynamic addresses",
          "Explain how a URL is resolved by DNS",
          "Describe real-time and on-demand bit streaming and the factors that affect it",
          "Describe the hardware of the internet, including the PSTN, dedicated lines and cell phone networks",
        ]],
      ]],
      ["Hardware", 3, 2, [
        ["Computer components", [
          "Describe input, output and storage devices, such as laser and 3D printers, microphones, speakers, touchscreens and VR headsets",
          "Describe magnetic, optical and solid-state storage",
          "Describe RAM and ROM, SRAM and DRAM, and PROM, EPROM and EEPROM, with their uses",
          "Explain the purpose of a buffer",
          "Describe embedded systems, with benefits and drawbacks",
        ]],
        ["Monitoring and control systems", ["Describe monitoring and control systems, sensors and actuators", "Explain the role of feedback in a control system"]],
        ["Logic gates and circuits", [
          "Use the symbols and truth tables of NOT, AND, OR, NAND, NOR and XOR",
          "Draw a logic circuit from a problem statement, a logic expression or a truth table",
          "Complete a truth table from a logic circuit or expression",
          "Write a logic expression from a circuit or truth table",
        ]],
      ]],
      ["Processor fundamentals", 3, 2, [
        ["CPU architecture", [
          "Describe the Von Neumann model and the stored program concept",
          "Describe the purpose of the registers PC, MAR, MDR, ACC, IX, CIR and Status Register",
          "Describe the ALU, control unit, system clock and immediate access store",
          "Describe the address, data and control buses",
          "Explain how clock speed, bus width, cache and the number of cores affect performance",
          "Describe ports such as USB, HDMI and VGA",
        ]],
        ["Fetch-execute cycle and interrupts", ["Describe the fetch-execute cycle, including in register transfer notation", "Explain interrupts and how they are handled"]],
        ["Assembly language", [
          "Explain the relationship between assembly language and machine code, and the two-pass assembler",
          "Use the addressing modes: immediate, direct, indirect, indexed and relative",
          "Trace an assembly language program",
          "Write or complete an assembly language program from the given instruction set",
        ]],
        ["Bit manipulation", ["Use logical, arithmetic and cyclic shifts", "Use AND, OR and XOR masks to test, set and clear bits"]],
      ]],
      ["System software", 2, 1, [
        ["Operating systems", [
          "Explain why a computer needs an operating system",
          "Describe memory, file, security, hardware and process management, and the user interface",
          "Describe utility software: disk formatter, virus checker, defragmentation, disk repair, file compression and back-up",
          "Explain program libraries and dynamic link libraries (DLLs)",
        ]],
        ["Language translators", [
          "Describe assemblers, compilers and interpreters, and compare compiling with interpreting",
          "Explain partial compilation and interpretation, as in Java",
          "Describe IDE features: coding aids, error detection, presentation and debugging (single stepping, breakpoints, variable watch)",
        ]],
      ]],
      ["Security, privacy and data integrity", 2, 1, [
        ["Data security", [
          "Explain the difference between security, privacy and integrity of data",
          "Describe threats such as malware (viruses, spyware), hacking, phishing and pharming",
          "Describe measures such as user accounts, passwords, biometrics, firewalls, anti-virus software, encryption and access rights",
        ]],
        ["Data integrity", [
          "Describe validation checks: range, format, length, presence, existence, limit, type and check digit",
          "Describe verification: double entry and visual check during input",
          "Describe parity checks (byte and block), checksums and echo checks during transfer",
        ]],
      ]],
      ["Ethics and ownership", 1, 1, [
        ["Ethics", ["Explain the need for professional ethics and codes of conduct, such as those of the BCS and IEEE", "Discuss the social, economic and environmental impact of AI"]],
        ["Ownership", ["Explain copyright and why it is needed", "Describe free software, open source, shareware and commercial licences"]],
      ]],
      ["Databases", 3, 2, [
        ["Database concepts", [
          "Explain the limitations of a file-based approach",
          "Use relational database terms: entity, table, record, field, tuple, attribute, primary, candidate, secondary and foreign key, referential integrity and indexing",
          "Draw and interpret an entity-relationship (E-R) diagram",
          "Normalise data to first, second and third normal form (1NF, 2NF, 3NF)",
        ]],
        ["DBMS", ["Describe the features of a DBMS: data management, data dictionary, data modelling, logical schema, data integrity and security", "Describe the developer interface and query processor"]],
        ["SQL", [
          "Write DDL to create a database or table, and to define primary and foreign keys",
          "Write a SELECT query with WHERE, ORDER BY and GROUP BY",
          "Write a query using INNER JOIN and SUM, COUNT or AVG",
          "Write INSERT, UPDATE and DELETE statements",
          "Explain what an SQL statement does or complete one",
        ]],
      ]],
    ]),
    buildPaper("9618", "2", "Fundamental Problem-solving and Programming Skills", 120, 75, [
      ["Algorithm design and problem-solving", 3, 2, [
        ["Computational thinking", ["Explain and use abstraction", "Explain and use decomposition"]],
        ["Algorithms", [
          "Write an algorithm in pseudocode",
          "Draw or complete a program flowchart",
          "Write an algorithm in structured English",
          "Use stepwise refinement to break a problem into steps",
          "Describe what an algorithm does, or convert between pseudocode, flowchart and structured English",
        ]],
      ]],
      ["Data types and structures", 3, 2, [
        ["Data types and records", ["Choose a suitable data type: INTEGER, REAL, CHAR, STRING, BOOLEAN, DATE", "Define and use a record type"]],
        ["Arrays", [
          "Declare and use one- and two-dimensional arrays",
          "Write a linear search",
          "Write a bubble sort",
        ]],
        ["Files", ["Explain why files are needed", "Write pseudocode to open, read, write, append to and close a text file"]],
        ["Abstract data types", ["Describe stacks, queues and linked lists", "Show how a stack, queue or linked list changes as items are added and removed", "Describe how a stack, queue or linked list is implemented with arrays and pointers"]],
      ]],
      ["Programming", 3, 2, [
        ["Programming basics", [
          "Declare and assign variables and constants",
          "Use built-in functions, including string manipulation (LEFT, RIGHT, MID, LENGTH, and similar) and random numbers",
          "Use arithmetic, logical and string operators",
          "Explain good programming practice: meaningful identifiers, comments, indentation and constants",
        ]],
        ["Constructs", ["Use selection: IF and CASE", "Use count-controlled, pre-condition and post-condition loops, and choose between them"]],
        ["Structured programming", [
          "Write a procedure or function, with parameters",
          "Explain passing parameters by value and by reference",
          "Explain the benefits of procedures and functions",
          "Write a full program or module from a description",
        ]],
      ]],
      ["Software development", 2, 2, [
        ["Program development life cycle", ["Describe the stages: analysis, design, coding, testing and maintenance", "Describe the waterfall, iterative and rapid application development (RAD) models, with benefits and drawbacks"]],
        ["Program design", ["Draw or interpret a structure chart", "Draw or interpret a state-transition diagram"]],
        ["Testing and maintenance", [
          "Identify syntax, logic and run-time errors, and correct an error in an algorithm",
          "Describe dry run, walkthrough, white-box, black-box, integration, alpha, beta and acceptance testing, and stub testing",
          "Choose normal, abnormal, extreme and boundary test data",
          "Complete a trace table",
          "Describe corrective, adaptive and perfective maintenance",
          "Use IDE features for coding and debugging: breakpoints, variable watch, single stepping, auto-complete and error highlighting",
        ]],
      ]],
    ]),
    buildPaper("9618", "3", "Advanced Theory", 90, 75, [
      ["Data representation", 3, 3, [
        ["User-defined data types", ["Explain why user-defined data types are needed", "Define and use enumerated and pointer types (non-composite)", "Define and use set, record and class types (composite)"]],
        ["File organisation and access", ["Describe serial, sequential and random file organisation", "Describe sequential and direct access, and choose a method for a task", "Explain hashing algorithms and how collisions are handled"]],
        ["Floating-point numbers", [
          "Convert between denary and normalised floating-point binary with a given mantissa and exponent",
          "Normalise a floating-point number and explain why",
          "Explain the trade-off between range and precision",
          "Explain rounding errors and the problems of representing some numbers",
        ]],
      ]],
      ["Communication and internet technologies", 2, 2, [
        ["Protocols", ["Explain why protocols are needed", "Describe the TCP/IP stack and the role of each layer", "Describe HTTP, FTP, POP3, IMAP and SMTP", "Describe BitTorrent and peer-to-peer file sharing"]],
        ["Switching", ["Describe circuit switching and packet switching, with benefits and drawbacks", "Explain the role of a router in packet switching"]],
      ]],
      ["Hardware and virtual machines", 3, 3, [
        ["Processors and parallel processing", [
          "Compare RISC and CISC processors",
          "Explain pipelining and how interrupts are handled in a pipeline",
          "Describe SISD, SIMD, MISD and MIMD, and massively parallel computers",
        ]],
        ["Virtual machines", ["Explain the concept of a virtual machine, with examples, benefits and limitations"]],
        ["Boolean algebra and logic circuits", [
          "Simplify a logic expression using Boolean algebra and De Morgan's laws",
          "Use a Karnaugh map to simplify an expression",
          "Describe and use half adders and full adders",
          "Describe SR and JK flip-flops and complete their truth tables",
          "Write a sum-of-products expression from a truth table",
        ]],
      ]],
      ["System software", 3, 3, [
        ["Operating systems", [
          "Explain how an OS maximises the use of resources and hides complexity",
          "Describe process states (running, ready, blocked) and the transitions between them",
          "Describe scheduling routines: round robin, shortest job first, first come first served and shortest remaining time",
          "Explain how interrupts are handled by the OS and the kernel",
          "Explain paging, segmentation and virtual memory, page replacement and disk thrashing",
        ]],
        ["Translation software", [
          "Describe the stages of compilation: lexical analysis, syntax analysis, code generation and optimisation",
          "Use Backus-Naur Form (BNF) and syntax diagrams",
          "Convert between infix and Reverse Polish Notation (RPN), and evaluate RPN using a stack",
        ]],
      ]],
      ["Security", 2, 2, [
        ["Encryption", ["Describe symmetric and asymmetric encryption, plaintext, ciphertext and public and private keys", "Describe quantum cryptography"]],
        ["Protocols and certificates", ["Describe SSL and TLS and how they are used", "Explain how digital certificates and digital signatures are produced and used"]],
      ]],
      ["Artificial intelligence", 2, 3, [
        ["Graphs and search", ["Use graphs to aid AI", "Apply Dijkstra's algorithm to a graph", "Apply the A* algorithm to a graph"]],
        ["Machine learning", [
          "Describe machine learning, and supervised, unsupervised and reinforcement learning",
          "Describe deep learning and artificial neural networks",
          "Explain back propagation of errors and regression",
        ]],
      ]],
      ["Computational thinking and programming paradigms", 3, 3, [
        ["Algorithms and ADTs", [
          "Describe linear and binary search, and insertion and bubble sort, and compare their performance",
          "Describe stacks, queues, linked lists, binary trees, dictionaries and hash tables, and how items are added, found and removed",
          "Use Big O notation for time and space complexity",
          "Write or complete an algorithm for an ADT or search in pseudocode",
        ]],
        ["Recursion", ["Describe the essential features of recursion and how a compiler uses a stack for it", "Trace a recursive algorithm"]],
        ["Programming paradigms", [
          "Describe low-level, imperative (procedural), object-oriented and declarative paradigms",
          "Explain object-oriented terms: class, object, attribute, method, encapsulation, inheritance, polymorphism, containment, getters and setters",
          "Write facts, rules and goals in a declarative language and work out the result of a goal",
          "Write or trace a low-level program using the addressing modes",
        ]],
        ["File processing and exceptions", ["Describe how records are stored, found and updated in serial, sequential and random files", "Explain exception handling, with examples"]],
      ]],
    ]),
    buildPaper("9618", "4", "Practical", 150, 75, [
      ["Programming fundamentals", 3, 2, [
        ["Variables, selection and iteration", ["Write code with variables, constants, selection and loops", "Use string handling and built-in functions"]],
        ["Arrays and records", ["Declare and process one- and two-dimensional arrays", "Define and use a record structure, or an array of records"]],
        ["Procedures and functions", ["Write procedures and functions with parameters and return values", "Validate input in code"]],
      ]],
      ["Searching and sorting", 3, 3, [
        ["Searching", ["Write a linear search", "Write a binary search, iterative or recursive"]],
        ["Sorting", ["Write a bubble sort, including an efficient version", "Write an insertion sort"]],
      ]],
      ["Abstract data types", 3, 3, [
        ["Stacks and queues", ["Implement a stack with an array and pointer: push and pop", "Implement a linear or circular queue: enqueue and dequeue"]],
        ["Linked lists", ["Implement a linked list with arrays of data and pointers: add, search, delete and traverse, using a free list"]],
        ["Binary trees", ["Implement a binary tree: insert, search and traverse (in-order, pre-order, post-order)"]],
      ]],
      ["Recursion", 2, 3, [
        ["Recursion", ["Write a recursive function or procedure", "Convert between recursive and iterative solutions"]],
      ]],
      ["Object-oriented programming", 3, 3, [
        ["Classes and objects", ["Write a class with private attributes, a constructor, getters and setters", "Create objects and call their methods"]],
        ["Inheritance and polymorphism", ["Write a subclass that inherits from a parent class", "Override a method (polymorphism)", "Use containment, such as an array of objects"]],
      ]],
      ["File processing and exception handling", 2, 2, [
        ["Text files", ["Read data from a text file into an array or objects", "Write or append data to a text file"]],
        ["Exceptions", ["Use exception handling, such as when opening a file or converting input"]],
      ]],
      ["Testing and output", 1, 1, [
        ["Testing", ["Run a program with test data and show its output", "Choose test data and explain the expected results"]],
      ]],
    ]),
  ],
};
