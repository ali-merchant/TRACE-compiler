
#ifndef AST_H
#define AST_H

/* ===================== AST BASIC STRUCTURES ===================== */

typedef enum {
    TYPE_NUM,
    TYPE_REAL,
    TYPE_CHAR,
    TYPE_TEXT,
    TYPE_BOOL,
    TYPE_EVENT,
    TYPE_UNKNOWN
} DataType;

typedef enum {
    NODE_PROGRAM,
    NODE_VAR_DECL,
    NODE_FUN_DECL,
    NODE_PARAM,
    NODE_BLOCK,
    NODE_EVENT_LIT,
    NODE_FIELD_INIT,
    NODE_STMT,
    NODE_EXPR
} NodeKind;

typedef struct Node {
    NodeKind kind;
    int line;
    int col;
} Node;

/* Generic linked list for AST children */
typedef struct NodeList {
    Node *node;
    struct NodeList *next;
} NodeList;

/* ===================== EXPRESSIONS ===================== */

typedef enum {
    EXPR_BINARY,
    EXPR_UNARY,
    EXPR_CALL,
    EXPR_INDEX,
    EXPR_VAR,
    EXPR_LITERAL,
    EXPR_FIELD
} ExprKind;

typedef enum {
    LIT_NUM,
    LIT_REAL,
    LIT_CHAR,
    LIT_TEXT,
    LIT_BOOL
} LiteralKind;

typedef struct Expr Expr;

struct Expr {
    Node base;
    ExprKind expr_kind;
    DataType type;

    union {
        struct {
            int op;
            Expr *left;
            Expr *right;
        } binary;

        struct {
            int op;
            Expr *operand;
        } unary;

        struct {
            char *name;
            NodeList *args;
        } call;

        struct {
            char *name;
            Expr *index;
        } index;

        struct {
            char *name;
        } var;

        struct {
            LiteralKind kind;
            union {
                int num;
                double real;
                int ch;
                char *text;
                int boolean;
            } value;
        } literal;

        struct {
            char *base_name;
            Expr *index;
            char *field_name;
        } field;
    } data;
};

/* ===================== EVENT LITERAL ===================== */

typedef struct FieldInit {
    Node base;
    char *name;
    Expr *value;
} FieldInit;

typedef struct EventLit {
    Node base;
    NodeList *fields;
} EventLit;

/* ===================== DECLARATIONS ===================== */

typedef struct VarDecl {
    Node base;
    DataType type;
    char *name;

    Expr *array_length;
    Expr *initializer;
    NodeList *array_initializer;
    EventLit *event_initializer;
    NodeList *event_array_initializer;
} VarDecl;

typedef struct Param {
    Node base;
    DataType type;
    char *name;
} Param;

typedef struct FunDecl {
    Node base;
    DataType return_type;
    char *name;
    NodeList *params;
    struct Block *body;
} FunDecl;

typedef struct Decl {
    Node *node;
    struct Decl *next;
} Decl;

typedef struct Program {
    Node base;
    Decl *declarations;
} Program;

/* ===================== STATEMENTS ===================== */

typedef enum {
    STMT_IF,
    STMT_SWITCH,
    STMT_FOR,
    STMT_WHILE,
    STMT_DO_WHILE,
    STMT_BLOCK,
    STMT_ASSIGN,
    STMT_RETURN,
    STMT_READ,
    STMT_WRITE
} StmtKind;

typedef struct Stmt Stmt;

typedef struct Block {
    Node base;
    NodeList *items;
} Block;

typedef struct Case {
    Node base;
    Expr *value;
    Stmt *body;
} Case;

struct Stmt {
    Node base;
    StmtKind stmt_kind;

    union {
        struct {
            Expr *condition;
            Stmt *then_branch;
            Stmt *else_branch;
        } if_stmt;

        struct {
            Expr *expression;
            NodeList *cases;
            Stmt *default_stmt;
        } switch_stmt;

        struct {
            struct Stmt *init;
            Expr *condition;
            struct Stmt *step;
            Stmt *body;
        } for_stmt;

        struct {
            Expr *condition;
            Stmt *body;
        } while_stmt;

        struct {
            Stmt *body;
            Expr *condition;
        } do_while_stmt;

        struct {
            Block *block;
        } block_stmt;

        struct {
            Expr *target;
            Expr *value;
        } assign;

        struct {
            Expr *value;
        } return_stmt;

        struct {
            Expr *target;
        } read_stmt;

        struct {
            Expr *value;
        } write_stmt;
    } data;
};

/* ===================== HELPER FUNCTION ===================== */

NodeList *ast_list_append(NodeList *list, Node *node);

#endif
