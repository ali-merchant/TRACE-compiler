#ifndef VM_H
#define VM_H

#include "tac.h"
#include <stdio.h>

typedef struct VmImage VmImage;

VmImage *vm_compile(const TacProg *prog, const SemResult *sem);
void vm_print(const VmImage *vm, FILE *out);
int vm_exec(VmImage *vm);
void vm_free(VmImage *vm);

#endif
