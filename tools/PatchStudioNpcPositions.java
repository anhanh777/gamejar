import java.nio.file.Files;
import java.nio.file.Path;
import jdk.internal.org.objectweb.asm.*;
import jdk.internal.org.objectweb.asm.tree.*;

public final class PatchStudioNpcPositions implements Opcodes {
    public static void main(String[] args) throws Exception {
        Path file = Path.of(args[0]);
        ClassNode model = new ClassNode();
        new ClassReader(Files.readAllBytes(file)).accept(model, 0);
        int changes = 0;
        for (MethodNode method : model.methods) {
            for (AbstractInsnNode node : method.instructions.toArray()) {
                if (!(node instanceof MethodInsnNode call) || !call.owner.equals("game/a") ||
                    !call.name.equals("a") || !call.desc.equals("([SI)V")) continue;
                if (!(call.getPrevious() instanceof VarInsnNode actor) || actor.getOpcode() != ILOAD ||
                    !(actor.getPrevious() instanceof VarInsnNode record) || record.getOpcode() != ALOAD)
                    throw new IllegalStateException("Unexpected NPC loader arguments");

                // The native loader has already applied the save's cached coordinates here.
                InsnList patch = new InsnList();
                patch.add(new VarInsnNode(ALOAD, 0));
                patch.add(new FieldInsnNode(GETFIELD, "game/k", "f", "I"));
                patch.add(new VarInsnNode(ALOAD, 0));
                patch.add(new FieldInsnNode(GETFIELD, "game/k", "g", "I"));
                patch.add(new VarInsnNode(ILOAD, actor.var));
                patch.add(new VarInsnNode(ALOAD, record.var));
                patch.add(new MethodInsnNode(INVOKESTATIC, "game/StudioNpcPositions", "apply", "(III[S)V", false));
                method.instructions.insertBefore(record, patch);
                changes++;
            }
        }
        if (changes != 4) throw new IllegalStateException("Unexpected NPC loader sites: " + changes);
        ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
        model.accept(writer);
        Files.write(file, writer.toByteArray());
    }
}
