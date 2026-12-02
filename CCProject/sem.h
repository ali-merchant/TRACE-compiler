#ifndef SEM_H
#define SEM_H

#include "ast.h"

typedef enum { SYM_VAR, SYM_ARRAY, SYM_FUNC } SymKind;

typedef struct Symbol {
    char *name;
    char *tac_name;
    char *func;
    SymKind kind;
    DataType type;
    int array_len;
    int param_index;
    int nparams;
    DataType *params;
    struct Symbol *next;
    struct Symbol *scope_next;
} Symbol;

typedef struct SemResult {
    int errors;
    Symbol *symbols;
    void *anns;
} SemResult;

SemResult *sem_analyze(Program *program);
const char *sem_tac_name(const SemResult *sem, const Node *node);
void sem_free(SemResult *sem);

#endif
