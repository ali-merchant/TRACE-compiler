#ifndef AST_H
#define AST_H
#include <stdio.h>

typedef enum { TYPE_NUM, TYPE_REAL, TYPE_CHAR, TYPE_TEXT, TYPE_BOOL, TYPE_EVENT, TYPE_UNKNOWN } DataType;
typedef enum { NODE_PROGRAM, NODE_VAR_DECL, NODE_FUN_DECL, NODE_PARAM, NODE_BLOCK, NODE_EVENT_LIT, NODE_FIELD_INIT, NODE_CASE, NODE_LITERAL, NODE_STMT, NODE_EXPR } NodeKind;
typedef struct Node { NodeKind kind; int line, col; } Node;
typedef struct NodeList { Node *node; struct NodeList *next; } NodeList;
typedef enum { EXPR_BINARY, EXPR_UNARY, EXPR_CALL, EXPR_INDEX, EXPR_VAR, EXPR_LITERAL, EXPR_FIELD, EXPR_ASSIGN } ExprKind;
typedef enum { LIT_NUM, LIT_REAL, LIT_CHAR, LIT_TEXT, LIT_BOOL } LiteralKind;
typedef struct Expr Expr;
typedef struct Literal Literal;
struct Literal { Node base; LiteralKind kind; union { int num; double real; int ch; char *text; int boolean; } value; };
struct Expr {
    Node base; ExprKind expr_kind; DataType type;
    union {
        struct { int op; Expr *left, *right; } binary;
        struct { int op; Expr *operand; } unary;
        struct { char *name; NodeList *args; } call;
        struct { char *name; Expr *index; } index;
        struct { char *name; } var;
        Literal *literal;
        struct { char *base_name; Expr *index; char *field_name; } field;
        struct Stmt *assignment;
    } data;
};
typedef struct FieldInit { Node base; char *name; Literal *value; } FieldInit;
typedef struct EventLit { Node base; NodeList *fields; } EventLit;
typedef struct VarDecl { Node base; DataType type; char *name; Literal *array_length; Expr *initializer; NodeList *array_initializer; EventLit *event_initializer; NodeList *event_array_initializer; } VarDecl;
typedef struct Param { Node base; DataType type; char *name; } Param;
struct Block;
typedef struct FunDecl { Node base; DataType return_type; char *name; NodeList *params; struct Block *body; } FunDecl;
typedef struct Decl { Node *node; struct Decl *next; } Decl;
typedef struct Program { Node base; Decl *declarations; } Program;
typedef enum { STMT_IF, STMT_SWITCH, STMT_FOR, STMT_WHILE, STMT_DO_WHILE, STMT_BLOCK, STMT_ASSIGN, STMT_RETURN, STMT_READ, STMT_WRITE } StmtKind;
typedef struct Stmt Stmt;
typedef struct Block { Node base; NodeList *items; } Block;
typedef struct Case { Node base; Literal *value; Stmt *body; } Case;
struct Stmt {
    Node base; StmtKind stmt_kind;
    union {
        struct { Expr *condition; Stmt *then_branch, *else_branch; } if_stmt;
        struct { Expr *expression; NodeList *cases; Stmt *default_stmt; } switch_stmt;
        struct { Stmt *init; Expr *condition; Stmt *step, *body; } for_stmt;
        struct { Expr *condition; Stmt *body; } while_stmt;
        struct { Stmt *body; Expr *condition; } do_while_stmt;
        struct { Block *block; } block_stmt;
        struct { Expr *target, *value; } assign;
        struct { Expr *value; } return_stmt;
        struct { Expr *target; } read_stmt;
        struct { Expr *value; } write_stmt;
    } data;
};
NodeList *ast_list_append(NodeList *, Node *);
Program *ast_program(Decl *, int, int);
Decl *ast_decl_append(Decl *, Node *);
VarDecl *ast_var_decl(DataType, char *, Literal *, Expr *, NodeList *, EventLit *, NodeList *, int, int);
Param *ast_param(DataType, char *, int, int);
FunDecl *ast_fun_decl(DataType, char *, NodeList *, Block *, int, int);
Block *ast_block(NodeList *, int, int);
EventLit *ast_event_lit(NodeList *, int, int);
FieldInit *ast_field_init(char *, Literal *, int, int);
Case *ast_case(Literal *, Stmt *, int, int);
Stmt *ast_stmt(StmtKind, int, int);
Expr *ast_binary(int, Expr *, Expr *, int, int);
Expr *ast_unary(int, Expr *, int, int);
Expr *ast_call(char *, NodeList *, int, int);
Expr *ast_index(char *, Expr *, int, int);
Expr *ast_var(char *, int, int);
Literal *ast_literal(LiteralKind, int, double, int, char *, int, int, int);
Expr *ast_expr_literal(Literal *, int, int);
Expr *ast_field(char *, Expr *, char *, int, int);
Expr *ast_assign_expr(struct Stmt *, int, int);
void ast_free(Node *);
void ast_free_list(NodeList *);
void ast_free_decls(Decl *);
void ast_print(const Program *, FILE *);
#endif
