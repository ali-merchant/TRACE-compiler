%code requires {
#include "ast.h"
}
%{
#include "ast.h"
#include <stdio.h>
#include <stdlib.h>
const char *trace_current_filename;
int yylex(void);
void yyerror(const char *message);
Program *trace_ast_root;
%}
%define parse.error verbose
%locations
%union { int num; double real; int ch; char *str; DataType dtype; Node *node; NodeList *list; Decl *decls; Expr *expr; Literal *literal; EventLit *eventlit; VarDecl *vardecl; Param *param; FunDecl *fundecl; Block *block; Stmt *stmt; Case *case_node; }
%token NUM REAL CHAR TEXT BOOL EVENT
%token YES NO
%token IF ELSE
%token SWITCH CASE DEFAULT
%token FOR WHILE DO
%token FN RETURN
%token READ WRITE
%token <str> IDENT
%token <num> INT_LIT
%token <real> REAL_LIT
%token <ch> CHAR_LIT
%token <str> TEXT_LIT
%token PLUS MINUS STAR SLASH PERCENT
%token GT LT GE LE EQ NE
%token AND OR NOT
%token ASSIGN
%token LPAREN RPAREN LBRACK RBRACK LBRACE RBRACE
%token SEMI COMMA COLON DOT
%type <dtype> type scalar_type
%type <decls> decl_list
%type <node> decl item
%type <vardecl> var_decl scalar_decl_tail event_decl_tail
%type <fundecl> fun_decl
%type <param> param
%type <block> block
%type <list> param_opt param_list item_list expr_list field_list event_lit_list case_list arg_opt
%type <eventlit> event_lit
%type <node> field_init
%type <stmt> stmt matched unmatched simple assign for_init for_step default_opt
%type <case_node> case_arm
%type <expr> expr or_expr and_expr comparison add mul unary primary lvalue
%type <literal> literal
%destructor { free($$); } <str>
%destructor { ast_free((Node *)$$); } <node> <vardecl> <fundecl> <param> <block> <eventlit> <stmt> <case_node> <expr> <literal>
%destructor { ast_free_list($$); } <list>
%destructor { ast_free_decls($$); } <decls>
%start program
%%
program: decl_list { trace_ast_root=ast_program($1, @$.first_line, @$.first_column); };
decl_list: %empty { $$=NULL; } | decl_list decl { $$=ast_decl_append($1,$2); };
decl: var_decl { $$=(Node*)$1; } | fun_decl { $$=(Node*)$1; };
type: scalar_type { $$=$1; } | EVENT { $$=TYPE_EVENT; };
scalar_type: NUM { $$=TYPE_NUM; } | REAL { $$=TYPE_REAL; } | CHAR { $$=TYPE_CHAR; } | TEXT { $$=TYPE_TEXT; } | BOOL { $$=TYPE_BOOL; };
var_decl: scalar_type IDENT scalar_decl_tail { $$=$3; $$->type=$1; $$->name=$2; $$->base.line=@1.first_line; $$->base.col=@1.first_column; }
 | EVENT IDENT event_decl_tail { $$=$3; $$->type=TYPE_EVENT; $$->name=$2; $$->base.line=@1.first_line; $$->base.col=@1.first_column; };
scalar_decl_tail: SEMI { $$=ast_var_decl(TYPE_UNKNOWN,NULL,NULL,NULL,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | ASSIGN expr SEMI { $$=ast_var_decl(TYPE_UNKNOWN,NULL,NULL,$2,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | LBRACK INT_LIT RBRACK SEMI { $$=ast_var_decl(TYPE_UNKNOWN,NULL,ast_literal(LIT_NUM,$2,0,0,NULL,0,@2.first_line,@2.first_column),NULL,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | LBRACK INT_LIT RBRACK ASSIGN LBRACE expr_list RBRACE SEMI { $$=ast_var_decl(TYPE_UNKNOWN,NULL,ast_literal(LIT_NUM,$2,0,0,NULL,0,@2.first_line,@2.first_column),NULL,$6,NULL,NULL,@1.first_line,@1.first_column); };
event_decl_tail: SEMI { $$=ast_var_decl(TYPE_EVENT,NULL,NULL,NULL,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | ASSIGN event_lit SEMI { $$=ast_var_decl(TYPE_EVENT,NULL,NULL,NULL,NULL,$2,NULL,@1.first_line,@1.first_column); }
 | ASSIGN expr SEMI { $$=ast_var_decl(TYPE_EVENT,NULL,NULL,$2,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | LBRACK INT_LIT RBRACK SEMI { $$=ast_var_decl(TYPE_EVENT,NULL,ast_literal(LIT_NUM,$2,0,0,NULL,0,@2.first_line,@2.first_column),NULL,NULL,NULL,NULL,@1.first_line,@1.first_column); }
 | LBRACK INT_LIT RBRACK ASSIGN LBRACE event_lit_list RBRACE SEMI { $$=ast_var_decl(TYPE_EVENT,NULL,ast_literal(LIT_NUM,$2,0,0,NULL,0,@2.first_line,@2.first_column),NULL,NULL,NULL,$6,@1.first_line,@1.first_column); };
fun_decl: FN type IDENT LPAREN param_opt RPAREN block { $$=ast_fun_decl($2,$3,$5,$7,@1.first_line,@1.first_column); };
param_opt: %empty { $$=NULL; } | param_list { $$=$1; };
param_list: param { $$=ast_list_append(NULL,(Node*)$1); } | param_list COMMA param { $$=ast_list_append($1,(Node*)$3); };
param: type IDENT { $$=ast_param($1,$2,@1.first_line,@1.first_column); };
event_lit: LBRACE field_list RBRACE { $$=ast_event_lit($2,@1.first_line,@1.first_column); };
field_list: field_init { $$=ast_list_append(NULL,$1); } | field_list COMMA field_init { $$=ast_list_append($1,$3); };
field_init: IDENT COLON literal { $$=(Node*)ast_field_init($1,$3,@1.first_line,@1.first_column); };
event_lit_list: event_lit { $$=ast_list_append(NULL,(Node*)$1); } | event_lit_list COMMA event_lit { $$=ast_list_append($1,(Node*)$3); };
block: LBRACE item_list RBRACE { $$=ast_block($2,@1.first_line,@1.first_column); };
item_list: %empty { $$=NULL; } | item_list item { $$=ast_list_append($1,$2); };
item: var_decl { $$=(Node*)$1; } | stmt { $$=(Node*)$1; };
stmt: matched { $$=$1; } | unmatched { $$=$1; };
matched: IF LPAREN expr RPAREN matched ELSE matched { $$=ast_stmt(STMT_IF,@1.first_line,@1.first_column); $$->data.if_stmt.condition=$3; $$->data.if_stmt.then_branch=$5; $$->data.if_stmt.else_branch=$7; }
 | simple { $$=$1; }
 | SWITCH LPAREN expr RPAREN LBRACE case_list default_opt RBRACE { $$=ast_stmt(STMT_SWITCH,@1.first_line,@1.first_column); $$->data.switch_stmt.expression=$3; $$->data.switch_stmt.cases=$6; $$->data.switch_stmt.default_stmt=$7; }
 | FOR LPAREN for_init SEMI expr SEMI for_step RPAREN matched { $$=ast_stmt(STMT_FOR,@1.first_line,@1.first_column); $$->data.for_stmt.init=$3; $$->data.for_stmt.condition=$5; $$->data.for_stmt.step=$7; $$->data.for_stmt.body=$9; }
 | WHILE LPAREN expr RPAREN matched { $$=ast_stmt(STMT_WHILE,@1.first_line,@1.first_column); $$->data.while_stmt.condition=$3; $$->data.while_stmt.body=$5; }
 | DO matched WHILE LPAREN expr RPAREN SEMI { $$=ast_stmt(STMT_DO_WHILE,@1.first_line,@1.first_column); $$->data.do_while_stmt.body=$2; $$->data.do_while_stmt.condition=$5; }
 | block { $$=ast_stmt(STMT_BLOCK,@1.first_line,@1.first_column); $$->data.block_stmt.block=$1; };
unmatched: IF LPAREN expr RPAREN stmt { $$=ast_stmt(STMT_IF,@1.first_line,@1.first_column); $$->data.if_stmt.condition=$3; $$->data.if_stmt.then_branch=$5; }
 | IF LPAREN expr RPAREN matched ELSE unmatched { $$=ast_stmt(STMT_IF,@1.first_line,@1.first_column); $$->data.if_stmt.condition=$3; $$->data.if_stmt.then_branch=$5; $$->data.if_stmt.else_branch=$7; }
 | FOR LPAREN for_init SEMI expr SEMI for_step RPAREN unmatched { $$=ast_stmt(STMT_FOR,@1.first_line,@1.first_column); $$->data.for_stmt.init=$3; $$->data.for_stmt.condition=$5; $$->data.for_stmt.step=$7; $$->data.for_stmt.body=$9; }
 | WHILE LPAREN expr RPAREN unmatched { $$=ast_stmt(STMT_WHILE,@1.first_line,@1.first_column); $$->data.while_stmt.condition=$3; $$->data.while_stmt.body=$5; }
 | DO unmatched WHILE LPAREN expr RPAREN SEMI { $$=ast_stmt(STMT_DO_WHILE,@1.first_line,@1.first_column); $$->data.do_while_stmt.body=$2; $$->data.do_while_stmt.condition=$5; };
simple: assign SEMI { $$=$1; } | RETURN expr SEMI { $$=ast_stmt(STMT_RETURN,@1.first_line,@1.first_column); $$->data.return_stmt.value=$2; } | READ lvalue SEMI { $$=ast_stmt(STMT_READ,@1.first_line,@1.first_column); $$->data.read_stmt.target=$2; } | WRITE expr SEMI { $$=ast_stmt(STMT_WRITE,@1.first_line,@1.first_column); $$->data.write_stmt.value=$2; };
for_init: %empty { $$=NULL; } | assign { $$=$1; };
for_step: %empty { $$=NULL; } | assign { $$=$1; };
assign: lvalue ASSIGN expr { $$=ast_stmt(STMT_ASSIGN,@1.first_line,@1.first_column); $$->data.assign.target=$1; $$->data.assign.value=$3; } | lvalue ASSIGN assign { $$=ast_stmt(STMT_ASSIGN,@1.first_line,@1.first_column); $$->data.assign.target=$1; $$->data.assign.value=ast_assign_expr($3,@3.first_line,@3.first_column); };
lvalue: IDENT { $$=ast_var($1,@1.first_line,@1.first_column); } | IDENT LBRACK expr RBRACK { $$=ast_index($1,$3,@1.first_line,@1.first_column); };
case_list: case_arm { $$=ast_list_append(NULL,(Node*)$1); } | case_list case_arm { $$=ast_list_append($1,(Node*)$2); };
case_arm: CASE literal COLON stmt { $$=ast_case($2,$4,@1.first_line,@1.first_column); };
default_opt: %empty { $$=NULL; } | DEFAULT COLON stmt { $$=$3; };
literal: INT_LIT { $$=ast_literal(LIT_NUM,$1,0,0,NULL,0,@1.first_line,@1.first_column); } | REAL_LIT { $$=ast_literal(LIT_REAL,0,$1,0,NULL,0,@1.first_line,@1.first_column); } | CHAR_LIT { $$=ast_literal(LIT_CHAR,0,0,$1,NULL,0,@1.first_line,@1.first_column); } | TEXT_LIT { $$=ast_literal(LIT_TEXT,0,0,0,$1,0,@1.first_line,@1.first_column); } | YES { $$=ast_literal(LIT_BOOL,0,0,0,NULL,1,@1.first_line,@1.first_column); } | NO { $$=ast_literal(LIT_BOOL,0,0,0,NULL,0,@1.first_line,@1.first_column); };
expr: or_expr { $$=$1; };
or_expr: and_expr { $$=$1; } | or_expr OR and_expr { $$=ast_binary(OR,$1,$3,@2.first_line,@2.first_column); };
and_expr: comparison { $$=$1; } | and_expr AND comparison { $$=ast_binary(AND,$1,$3,@2.first_line,@2.first_column); };
comparison: add { $$=$1; } | comparison GT add { $$=ast_binary(GT,$1,$3,@2.first_line,@2.first_column); } | comparison LT add { $$=ast_binary(LT,$1,$3,@2.first_line,@2.first_column); } | comparison GE add { $$=ast_binary(GE,$1,$3,@2.first_line,@2.first_column); } | comparison LE add { $$=ast_binary(LE,$1,$3,@2.first_line,@2.first_column); } | comparison EQ add { $$=ast_binary(EQ,$1,$3,@2.first_line,@2.first_column); } | comparison NE add { $$=ast_binary(NE,$1,$3,@2.first_line,@2.first_column); };
add: mul { $$=$1; } | add PLUS mul { $$=ast_binary(PLUS,$1,$3,@2.first_line,@2.first_column); } | add MINUS mul { $$=ast_binary(MINUS,$1,$3,@2.first_line,@2.first_column); };
mul: unary { $$=$1; } | mul STAR unary { $$=ast_binary(STAR,$1,$3,@2.first_line,@2.first_column); } | mul SLASH unary { $$=ast_binary(SLASH,$1,$3,@2.first_line,@2.first_column); } | mul PERCENT unary { $$=ast_binary(PERCENT,$1,$3,@2.first_line,@2.first_column); };
unary: primary { $$=$1; } | NOT unary { $$=ast_unary(NOT,$2,@1.first_line,@1.first_column); } | MINUS unary { $$=ast_unary(MINUS,$2,@1.first_line,@1.first_column); } | PLUS unary { $$=ast_unary(PLUS,$2,@1.first_line,@1.first_column); };
primary: INT_LIT { $$=ast_expr_literal(ast_literal(LIT_NUM,$1,0,0,NULL,0,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | REAL_LIT { $$=ast_expr_literal(ast_literal(LIT_REAL,0,$1,0,NULL,0,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | CHAR_LIT { $$=ast_expr_literal(ast_literal(LIT_CHAR,0,0,$1,NULL,0,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | TEXT_LIT { $$=ast_expr_literal(ast_literal(LIT_TEXT,0,0,0,$1,0,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | YES { $$=ast_expr_literal(ast_literal(LIT_BOOL,0,0,0,NULL,1,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | NO { $$=ast_expr_literal(ast_literal(LIT_BOOL,0,0,0,NULL,0,@1.first_line,@1.first_column),@1.first_line,@1.first_column); } | IDENT { $$=ast_var($1,@1.first_line,@1.first_column); } | IDENT LPAREN arg_opt RPAREN { $$=ast_call($1,$3,@1.first_line,@1.first_column); } | IDENT LBRACK expr RBRACK { $$=ast_index($1,$3,@1.first_line,@1.first_column); } | IDENT DOT IDENT { $$=ast_field($1,NULL,$3,@1.first_line,@1.first_column); } | IDENT LBRACK expr RBRACK DOT IDENT { $$=ast_field($1,$3,$6,@1.first_line,@1.first_column); } | LPAREN expr RPAREN { $$=$2; };
arg_opt: %empty { $$=NULL; } | expr_list { $$=$1; };
expr_list: expr { $$=ast_list_append(NULL,(Node*)$1); } | expr_list COMMA expr { $$=ast_list_append($1,(Node*)$3); };
%%
void yyerror(const char *message) { fprintf(stderr,"%s:%d:%d: syntax: %s\n", trace_current_filename ? trace_current_filename : "<input>", yylloc.first_line, yylloc.first_column, message); }
